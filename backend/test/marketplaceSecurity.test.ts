import assert from "node:assert/strict";
import { createHash, randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import argon2 from "argon2";
import type { Express } from "express";
import { pool } from "../src/config/db.js";
import { postgresRateLimitStore } from "../src/middleware/rateLimit.js";
import { createSession } from "../src/services/sessionService.js";

const owner = randomUUID();
const buyer = randomUUID();
const users = [owner, buyer];
const ids: string[] = [];
const rateKeys: string[] = [];
const marker = `BrowseTest${randomUUID().slice(0, 8)}`;
const trustedOrigin = "http://localhost:5173";
const productionOrigin = "https://tradeit.example";
const servers: ReturnType<Express["listen"]>[] = [];
const password = "fixture-password-123";
let createApp: () => Express;
let url: string;
let sellerCookie: string;
let buyerCookie: string;

async function listen(app: Express) {
  const server = app.listen(0, "127.0.0.1");
  servers.push(server);
  await once(server, "listening");
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
}

before(async () => {
  const hash = await argon2.hash(password, { type: argon2.argon2id });
  await pool.query(
    `INSERT INTO users (id, email, password_hash)
     SELECT id, id || '@example.test', $2 FROM unnest($1::uuid[]) AS u(id)`, [users, hash]
  );
  [sellerCookie, buyerCookie] = await Promise.all(users.map(async (user) => `tradeit_session=${(await createSession(user)).token}`));
  process.env.CLOUDINARY_CLOUD_NAME ||= "test";
  process.env.CLOUDINARY_API_KEY ||= "test";
  process.env.CLOUDINARY_API_SECRET ||= "test";
  process.env.APP_ORIGINS = trustedOrigin;
  ({ createApp } = await import("../src/app.js"));
  url = await listen(createApp());
});

after(async () => {
  try {
    await Promise.all(servers.map((server) => new Promise<void>((resolve, reject) =>
      server.close((error) => error ? reject(error) : resolve()))));
    await pool.query("DELETE FROM api_rate_limits WHERE bucket_key = ANY($1::text[])", [rateKeys]);
    await pool.query("DELETE FROM listing_reservations WHERE listing_id = ANY($1::uuid[])", [ids]);
    await pool.query(
      `DELETE FROM exchange_sessions WHERE purchase_request_id IN
       (SELECT id FROM purchase_requests WHERE listing_id = ANY($1::uuid[]))`, [ids]
    );
    await pool.query("DELETE FROM purchase_requests WHERE listing_id = ANY($1::uuid[])", [ids]);
    await pool.query("DELETE FROM listings WHERE id = ANY($1::uuid[])", [ids]);
    await pool.query("DELETE FROM users WHERE id = ANY($1::uuid[])", [users]);
  } finally {
    await pool.end();
  }
});

async function addListing(options: {
  title?: string; description?: string; type?: "SELL" | "TRADE" | "BOTH";
  status?: "ACTIVE" | "SOLD" | "TRADED" | "REMOVED"; price?: number | null; createdAt?: string;
} = {}) {
  const id = randomUUID();
  const { title = marker, description = null, type = "SELL", status = "ACTIVE", price = 20, createdAt = "2026-01-01T00:00:00Z" } = options;
  await pool.query(
    `INSERT INTO listings (id, owner_id, title, description, price, listing_type, status, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [id, owner, title, description, price, type, status, createdAt]
  );
  ids.push(id);
  return id;
}

async function expectStatus(response: Response, status: number) {
  const body = await response.json();
  assert.equal(response.status, status, body.message);
  return body;
}

function browse(query: Record<string, string>) {
  return fetch(`${url}/listings?${new URLSearchParams(query)}`);
}

function mutate(path: string, body: object, options: { method?: string; cookie?: string; origin?: string; base?: string } = {}) {
  const { cookie, base = url, method = "POST", origin = trustedOrigin } = options;
  return fetch(`${base}${path}`, {
    method,
    headers: {
      Origin: origin, "Content-Type": "application/json", "X-TradeIt-Request": "1",
      ...(cookie && { Cookie: cookie })
    },
    body: JSON.stringify(body)
  });
}

test("search matches literal title and description substrings case-insensitively", async () => {
  const titleHit = await addListing({ title: `${marker} Mechanical Keyboard` });
  const descriptionHit = await addListing({ title: "Unrelated title", description: `${marker.toLowerCase()} in the description` });
  const literal = await addListing({ title: `${marker} 50%_off` });
  const results = await expectStatus(await browse({ q: marker.toUpperCase() }), 200);
  assert.deepEqual(new Set(results.listings.map((item: { id: string }) => item.id)), new Set([titleHit, descriptionHit, literal]));
  assert.equal(results.count, 3);
  assert.deepEqual(results.pagination, { page: 1, pageSize: 20, total: 3, totalPages: 1 });
  assert.deepEqual((await expectStatus(await browse({ q: "mechanical key" }), 200)).listings.map((item: { id: string }) => item.id), [titleHit]);
  assert.deepEqual((await expectStatus(await browse({ q: "%_" }), 200)).listings.map((item: { id: string }) => item.id), [literal]);
  const injection = await expectStatus(await browse({ q: `%' OR '1'='1 --` }), 200);
  assert.equal(injection.pagination.total, 0);
});

test("type, price, dates, and null prices filter and sort consistently", async () => {
  const token = `${marker} sort`;
  const first = await addListing({ title: token, type: "TRADE", price: null, createdAt: "2026-01-01" });
  const second = await addListing({ title: token, type: "SELL", price: 5, createdAt: "2026-01-02" });
  const third = await addListing({ title: token, type: "BOTH", price: 25, createdAt: "2026-01-03" });
  for (const [query, expected] of [
    [{ sort: "oldest" }, [first, second, third]],
    [{ sort: "newest" }, [third, second, first]],
    [{ sort: "priceAsc" }, [second, third, first]],
    [{ sort: "priceDesc" }, [third, second, first]],
    [{ type: "TRADE" }, [first]],
    [{ type: "SELL" }, [second]],
    [{ type: "BOTH" }, [third]],
    [{ type: "ALL", minPrice: "5.00", maxPrice: "25" }, [third, second]],
    [{ type: "TRADE", minPrice: "0" }, []],
    [{ maxPrice: "5" }, [second]]
  ] as [Record<string, string>, string[]][]) {
    const { listings } = await expectStatus(await browse({ q: token, ...query }), 200);
    assert.deepEqual(listings.map((item: { id: string }) => item.id), expected);
  }

  for (const query of [
    { minPrice: "-1" }, { maxPrice: "20.001" }, { minPrice: "10", maxPrice: "5" },
    { minPrice: "1e2" }, { maxPrice: "10000000000" }, { page: "0" }, { page: "10001" },
    { pageSize: "51" }, { page: "1.5" }, { q: "z".repeat(121) }, { type: "UNKNOWN" },
    { sort: "title" }, { category: "electronics" }
  ]) await expectStatus(await browse(query as Record<string, string>), 400);
  await expectStatus(await fetch(`${url}/listings?page=1&page=2`), 400);
});

test("pagination defaults to 20 and returns stable pages and empty-page totals", async () => {
  const token = `${marker} pages`;
  const expected = (await Promise.all(Array.from({ length: 21 }, () => addListing({ title: token })))).sort().reverse();
  const search = { q: token };
  const first = await expectStatus(await browse(search), 200);
  const second = await expectStatus(await browse({ ...search, page: "2" }), 200);
  const third = await expectStatus(await browse({ ...search, page: "3" }), 200);
  assert.equal(first.count, 20);
  assert.equal(second.count, 1);
  assert.deepEqual(third.pagination, { page: 3, pageSize: 20, total: 21, totalPages: 2 });
  assert.equal(third.count, 0);
  assert.deepEqual([...first.listings, ...second.listings].map((item) => item.id), expected);
  const max = await expectStatus(await browse({ ...search, pageSize: "50", sort: "oldest" }), 200);
  assert.equal(max.count, 21);
  assert.deepEqual(max.listings.map((item: { id: string }) => item.id), expected.reverse());
});

test("reserved, sold, removed and traded listings stay out of browse and public profiles", async () => {
  const token = `${marker} availability`;
  const active = await addListing({ title: token });
  const reserved = await addListing({ title: token });
  for (const status of ["REMOVED", "TRADED", "SOLD"] as const) await addListing({ title: token, status });
  const { purchaseRequest } = await expectStatus(await mutate("/purchase-requests", {
    listingId: reserved, offeredPrice: 15
  }, { cookie: buyerCookie }), 201);
  await expectStatus(await mutate(`/purchase-requests/${purchaseRequest.id}/accept`, {}, {
    cookie: buyerCookie, method: "PATCH"
  }), 403);
  await expectStatus(await mutate(`/purchase-requests/${purchaseRequest.id}/accept`, {}, {
    cookie: sellerCookie, method: "PATCH"
  }), 200);
  const results = await expectStatus(await browse({ q: token }), 200);
  assert.deepEqual(results.listings.map((item: { id: string }) => item.id), [active]);
  const marketplace = await expectStatus(await fetch(`${url}/listings`), 200);
  assert.equal(marketplace.listings.some((item: { id: string }) => item.id === reserved), false);
  const profile = await expectStatus(await fetch(`${url}/profiles/${owner}`), 200);
  assert.equal(profile.listings.some((item: { id: string }) => item.id === reserved), false);
  const mine = await expectStatus(await fetch(`${url}/listings/mine`, { headers: { Cookie: sellerCookie } }), 200);
  assert.ok(mine.listings.some((item: { id: string }) => item.id === reserved));
  const detail = await expectStatus(await fetch(`${url}/listings/${reserved}`), 200);
  assert.equal(detail.listing.is_reserved, true);
});

test("CSRF and CORS restrict mutations and uploads; request errors and security headers are safe", async () => {
  const path = `${url}/profile/me`;
  const json = JSON.stringify({ displayName: "Blocked profile update" });
  for (const headers of [
    { Origin: trustedOrigin },
    { Origin: "https://other.example", "X-TradeIt-Request": "1" },
    { Origin: "null", "X-TradeIt-Request": "1" },
    { "Sec-Fetch-Site": "cross-site", "X-TradeIt-Request": "1" }
  ]) {
    const response = await fetch(path, {
      method: "PATCH",
      headers: { ...headers, Cookie: sellerCookie, "Content-Type": "application/json" } as Record<string, string>,
      body: json
    });
    if (headers.Origin === "https://other.example") assert.equal(response.headers.get("access-control-allow-origin"), null);
    await expectStatus(response, 403);
  }

  const preflight = await fetch(path, { method: "OPTIONS", headers: {
    Origin: trustedOrigin, "Access-Control-Request-Method": "PATCH",
    "Access-Control-Request-Headers": "Content-Type,X-TradeIt-Request"
  } });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get("access-control-allow-origin"), trustedOrigin);
  assert.equal(preflight.headers.get("access-control-allow-credentials"), "true");
  assert.match(preflight.headers.get("access-control-allow-headers")!, /X-TradeIt-Request/i);
  const deniedPreflight = await fetch(path, { method: "OPTIONS", headers: {
    Origin: "https://other.example", "Access-Control-Request-Method": "PATCH",
    "Access-Control-Request-Headers": "X-TradeIt-Request"
  } });
  assert.equal(deniedPreflight.headers.get("access-control-allow-origin"), null);

  const image = new FormData();
  image.append("avatar", new Blob(["invalid-file"], { type: "image/png" }), "avatar.png");
  await expectStatus(await fetch(`${url}/profile/me/avatar`, {
    method: "POST", headers: { Origin: "https://other.example", Cookie: sellerCookie }, body: image
  }), 403);
  await expectStatus(await mutate("/profile/me", { displayName: "Updated" }, { method: "PATCH" }), 401);
  const safe = await mutate("/profile/me", { displayName: "Updated" }, { method: "PATCH", cookie: sellerCookie });
  assert.equal(safe.headers.get("x-content-type-options"), "nosniff");
  assert.equal(safe.headers.get("x-frame-options"), "DENY");
  assert.equal(safe.headers.get("cache-control"), "no-store");
  assert.equal(safe.headers.get("x-powered-by"), null);
  await expectStatus(safe, 200);
  await expectStatus(await mutate("/auth/login", { email: "oversize", password: "x".repeat(17_000) }), 413);
  const malformed = await fetch(`${url}/auth/login`, {
    method: "POST", headers: { Origin: trustedOrigin, "Content-Type": "application/json", "X-TradeIt-Request": "1" },
    body: '{"password":"private-invalid-json"'
  });
  assert.equal(malformed.status, 400);
  assert.doesNotMatch(await malformed.text(), /private-invalid-json|SyntaxError/);
});

test("login limits normalized email-plus-IP and IP, and registration limits anonymous attempts", async () => {
  const email = `${randomUUID()}@example.test`;
  const wrong = await expectStatus(await mutate("/auth/login", { email: `${owner}@example.test`, password: "wrong" }), 401);
  for (let count = 0; count < 10; count++) {
    const failure = await expectStatus(await mutate("/auth/login", { email, password: "wrong" }), 401);
    assert.equal(failure.message, wrong.message);
  }
  const blocked = await mutate("/auth/login", { email: email.toUpperCase(), password: "wrong" });
  await expectStatus(blocked, 429);
  assert.equal(blocked.headers.get("ratelimit-limit"), "10");
  assert.equal(blocked.headers.get("ratelimit-remaining"), "0");
  assert.ok(Number(blocked.headers.get("retry-after")) > 0);
  for (let count = 0; count < 18; count++) await expectStatus(await mutate("/auth/login", {}), 400);
  const ipBlocked = await mutate("/auth/login", {});
  assert.equal(ipBlocked.headers.get("ratelimit-limit"), "30");
  await expectStatus(ipBlocked, 429);

  for (let count = 0; count < 10; count++) await expectStatus(await mutate("/auth/register", {}), 400);
  await expectStatus(await mutate("/auth/register", {}), 429);
});

test("PostgreSQL rate-limit stores share atomic quotas and reset expired windows", async () => {
  const first = postgresRateLimitStore(pool);
  const second = postgresRateLimitStore(pool);
  const key = `test-${randomUUID()}`;
  rateKeys.push(key);
  const attempts = await Promise.all(Array.from({ length: 18 }, (_, index) =>
    (index % 2 ? first : second)(key, 6, 60)));
  assert.equal(attempts.filter((quota) => quota.allowed).length, 6);
  assert.ok(attempts.filter((quota) => !quota.allowed).every((quota) => quota.remaining === 0));
  await pool.query("UPDATE api_rate_limits SET expires_at = now() - interval '1 second' WHERE bucket_key = $1", [key]);
  assert.deepEqual(await second(key, 6, 60), { allowed: true, remaining: 5, retryAfter: 60 });
});

test("production emits secure session cookies, revokes logout, and rejects insecure origin configuration", async () => {
  const previous = process.env.NODE_ENV;
  process.env.NODE_ENV = "production";
  process.env.APP_ORIGINS = "http://tradeit.example";
  assert.throws(createApp, /HTTPS/);
  process.env.APP_ORIGINS = productionOrigin;
  try {
    const production = await listen(createApp());
    const betaInvite = randomBytes(24).toString("hex");
    process.env.BETA_INVITE_CODE = betaInvite;
    rateKeys.push(createHash("sha256").update("register").update("\0").update("127.0.0.1").digest("hex"));
    const registration = { email: `${randomUUID()}@example.test`, password, name: "Invited tester" };
    const registrationOptions = { base: production, origin: productionOrigin };
    await expectStatus(await mutate("/auth/register", registration, registrationOptions), 403);
    await expectStatus(await mutate("/auth/register", { ...registration, betaInvite: "invalid" }, registrationOptions), 403);
    const accepted = await expectStatus(await mutate("/auth/register", { ...registration, betaInvite }, registrationOptions), 201);
    users.push(accepted.user.id);
    assert.ok(!JSON.stringify(accepted).includes(betaInvite));
    const email = `${buyer}@example.test`;
    for (const [scope, subject] of [["login-ip", "127.0.0.1"], ["login-email-ip", `127.0.0.1\0${email}`]]) {
      rateKeys.push(createHash("sha256").update(scope).update("\0").update(subject).digest("hex"));
    }
    const login = await mutate("/auth/login", { email, password }, { base: production, origin: productionOrigin });
    await expectStatus(login, 200);
    const setCookie = login.headers.get("set-cookie")!;
    assert.match(setCookie, /Secure/i);
    assert.match(setCookie, /HttpOnly/i);
    assert.match(setCookie, /SameSite=Lax/i);
    assert.ok(login.headers.has("strict-transport-security"));
    const cookie = setCookie.split(";")[0]!;
    await expectStatus(await fetch(`${production}/auth/me`, { headers: { Cookie: cookie } }), 200);
    await expectStatus(await mutate("/auth/logout", {}, { cookie, base: production, origin: productionOrigin }), 200);
    await expectStatus(await fetch(`${production}/auth/me`, { headers: { Cookie: cookie } }), 401);
  } finally {
    if (previous === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previous;
    delete process.env.BETA_INVITE_CODE;
    process.env.APP_ORIGINS = trustedOrigin;
  }
});
