import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import express from "express";
import { pool } from "../src/config/db.js";
import purchaseExchangeRoutes from "../src/routes/purchaseExchangeRoutes.js";
import purchaseRequestRoutes from "../src/routes/purchaserequestRoutes.js";
import { createSession } from "../src/services/sessionService.js";

const buyerId = randomUUID();
const sellerId = randomUUID();
const outsiderId = randomUUID();
const rateTestUserId = randomUUID();
const users = [buyerId, sellerId, outsiderId, rateTestUserId];
const listingIds: string[] = [];
let buyer: string;
let seller: string;
let outsider: string;
let url: string;
let server: ReturnType<ReturnType<typeof express>["listen"]> | undefined;

before(async () => {
  await pool.query(
    `INSERT INTO users (id, email, password_hash)
     SELECT id, id || '@example.test', 'test' FROM unnest($1::uuid[]) AS u(id)`,
    [users]
  );
  [buyer, seller, outsider] = await Promise.all(users.map(async (id) => `tradeit_session=${(await createSession(id)).token}`));

  const app = express();
  app.use("/api/purchase-exchanges", purchaseExchangeRoutes);
  app.use(express.json());
  app.use("/api/purchase-requests", purchaseRequestRoutes);
  // Listing CRUD loads the upload module, but these tests never call Cloudinary.
  process.env.CLOUDINARY_CLOUD_NAME ||= "test";
  process.env.CLOUDINARY_API_KEY ||= "test";
  process.env.CLOUDINARY_API_SECRET ||= "test";
  app.use("/api/listings", (await import("../src/routes/listingRoutes.js")).default);
  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
});

after(async () => {
  try {
    if (server) {
      await new Promise<void>((resolve, reject) =>
        server!.close((error) => error ? reject(error) : resolve())
      );
    }
    const sessionIds = `SELECT es.id FROM exchange_sessions es JOIN purchase_requests pr
                        ON es.purchase_request_id = pr.id WHERE pr.listing_id = ANY($1::uuid[])`;
    await pool.query(`DELETE FROM exchange_confirmations WHERE session_id IN (${sessionIds})`, [listingIds]);
    await pool.query("DELETE FROM listing_reservations WHERE listing_id = ANY($1::uuid[])", [listingIds]);
    await pool.query(`DELETE FROM exchange_sessions WHERE id IN (${sessionIds})`, [listingIds]);
    await pool.query(
      "DELETE FROM transaction_events WHERE purchase_request_id IN (SELECT id FROM purchase_requests WHERE listing_id = ANY($1::uuid[]))",
      [listingIds]
    );
    await pool.query("DELETE FROM listing_images WHERE listing_id = ANY($1::uuid[])", [listingIds]);
    await pool.query("DELETE FROM purchase_requests WHERE listing_id = ANY($1::uuid[])", [listingIds]);
    await pool.query("DELETE FROM listings WHERE id = ANY($1::uuid[])", [listingIds]);
    await pool.query("DELETE FROM users WHERE id = ANY($1::uuid[])", [users]);
  } finally {
    await pool.end();
  }
});

async function request(path: string, cookie: string, expected: number, method = "GET", body?: object) {
  const response = await fetch(`${url}${path}`, {
    method,
    headers: { Cookie: cookie, ...(body && { "Content-Type": "application/json" }) },
    ...(body && { body: JSON.stringify(body) })
  });
  const data = await response.json();
  assert.equal(response.status, expected, data.message);
  if (path.startsWith("/purchase-exchanges")) assert.equal(response.headers.get("Cache-Control"), "no-store");
  return data;
}

const imageUrl = "https://example.test/handoff-photo.png";

async function acceptedPurchase() {
  const listingId = randomUUID();
  await pool.query(
    `INSERT INTO listings (id, owner_id, title, listing_type, price)
     VALUES ($1, $2, 'Handoff test listing', 'SELL', 25)`,
    [listingId, sellerId]
  );
  listingIds.push(listingId);
  await pool.query(
    `INSERT INTO listing_images (listing_id, image_url, position) VALUES
     ($1, 'https://example.test/second-photo.png', 1), ($1, $2, 0)`,
    [listingId, imageUrl]
  );
  const creation = await request("/purchase-requests", buyer, 201, "POST", { listingId, offeredPrice: 20 });
  const acceptance = await request(`/purchase-requests/${creation.purchaseRequest.id}/accept`, seller, 200, "PATCH");
  return { id: acceptance.exchangeSessionId as string, listingId, requestId: creation.purchaseRequest.id as string };
}

async function challenge(id: string, cookie: string) {
  const result = await request(`/purchase-exchanges/${id}/challenge`, cookie, 200, "POST", {});
  return result.challenge as { code: string; expiresAt: string };
}

function confirm(id: string, cookie: string, code: string, status: number, handoffConfirmed = true) {
  return request(`/purchase-exchanges/${id}/confirm`, cookie, status, "POST", { code, handoffConfirmed });
}

async function state(id: string) {
  const { rows: [row] } = await pool.query(
    `SELECT es.status AS exchange, pr.status AS request, l.status AS listing,
            lr.session_id AS reservation
     FROM exchange_sessions es JOIN purchase_requests pr ON pr.id = es.purchase_request_id
     JOIN listings l ON l.id = pr.listing_id
     LEFT JOIN listing_reservations lr ON lr.listing_id = l.id
     WHERE es.id = $1`,
    [id]
  );
  return row;
}

test("only actual purchase participants can view sessions, issue codes, or redeem", async () => {
  const { id } = await acceptedPurchase();
  const other = await acceptedPurchase();
  const { code } = await challenge(id, seller);
  await request("/purchase-exchanges", "", 401);
  assert.deepEqual((await request("/purchase-exchanges", outsider, 200)).exchanges, []);
  for (const [cookie, role] of [[buyer, "buyer"], [seller, "seller"]]) {
    const { exchanges } = await request("/purchase-exchanges", cookie!, 200);
    const exchange = exchanges.find((entry: { id: string }) => entry.id === id);
    assert.equal(exchange.role, role);
    assert.equal(exchange.listing_image_url, imageUrl);
    assert.deepEqual(Object.keys(exchange).sort(), [
      "buyer_confirmed_at", "created_at", "handoff_available", "id", "listing_image_url", "listing_title",
      "offered_price", "role", "seller_confirmed_at", "status"
    ]);
  }
  await request(`/purchase-exchanges/${id}/challenge`, outsider, 404, "POST", {});
  await request("/purchase-exchanges/invalid/challenge", seller, 400, "POST", {});
  await confirm(id, outsider, code, 404);
  await confirm(id, "", code, 401);
  await confirm(other.id, buyer, code, 400);
  await confirm(id, seller, code, 400);
  await confirm(id, buyer, code, 400, false);
  await request(`/purchase-exchanges/${id}/confirm`, buyer, 400, "POST", {
    code, handoffConfirmed: true, userId: sellerId
  });
  assert.deepEqual(await state(id), { exchange: "IN_PROGRESS", request: "ACCEPTED", listing: "ACTIVE", reservation: id });
});

test("only a hash is stored, rotation replaces the code, and expiry preserves the reservation", async () => {
  const { id, listingId } = await acceptedPurchase();
  const first = await challenge(id, seller);
  const second = await challenge(id, seller);
  assert.match(second.code, /^[0123456789ABCDEFGHJKMNPQRSTVWXYZ]{12}$/);
  assert.notEqual(first.code, second.code);
  const { rows: [stored] } = await pool.query(
    `SELECT challenge_hash, expires_at, challenge_used_at, status
     FROM exchange_confirmations WHERE session_id = $1 AND user_id = $2`,
    [id, sellerId]
  );
  assert.equal(stored.challenge_hash, createHash("sha256").update(second.code).digest("hex"));
  assert.equal(stored.expires_at.toISOString(), second.expiresAt);
  assert.ok(Date.parse(second.expiresAt) > Date.now());
  assert.ok(Date.parse(second.expiresAt) <= Date.now() + 120_000);
  assert.equal(stored.challenge_used_at, null);
  assert.equal(stored.status, "PENDING");
  await confirm(id, buyer, first.code, 400);
  await confirm(id, buyer, "!", 400);

  await pool.query("UPDATE exchange_confirmations SET expires_at = now() - interval '1 second' WHERE session_id = $1", [id]);
  await confirm(id, buyer, second.code, 410);
  assert.deepEqual(await state(id), { exchange: "IN_PROGRESS", request: "ACCEPTED", listing: "ACTIVE", reservation: id });
  await request(`/listings/${listingId}`, seller, 409, "DELETE");
  const third = await challenge(id, seller);
  await confirm(id, buyer, third.code, 200);
});

test("records each participant’s confirmation independently and completes only after both participants confirm", async () => {
  const { id, listingId, requestId } = await acceptedPurchase();
  await request(`/listings/${listingId}`, buyer, 200);
  await request(`/listings/${listingId}`, seller, 409, "DELETE");
  const sellerChallenge = await challenge(id, seller);
  const grouped = sellerChallenge.code.toLowerCase().match(/.{4}/g)!.join("-");
  const first = await confirm(id, buyer, grouped, 200);
  assert.ok(first.exchange.buyer_confirmed_at);
  assert.equal(first.exchange.seller_confirmed_at, null);
  assert.deepEqual(await state(id), { exchange: "IN_PROGRESS", request: "ACCEPTED", listing: "ACTIVE", reservation: id });
  const { rows: [used] } = await pool.query(
    "SELECT status, confirmed_at, challenge_used_at FROM exchange_confirmations WHERE session_id = $1 AND user_id = $2",
    [id, sellerId]
  );
  assert.equal(used.status, "PENDING");
  assert.equal(used.confirmed_at, null);
  assert.ok(used.challenge_used_at);
  await confirm(id, buyer, sellerChallenge.code, 409);
  await request(`/purchase-exchanges/${id}/challenge`, seller, 409, "POST", {});

  const buyerChallenge = await challenge(id, buyer);
  const second = await confirm(id, seller, buyerChallenge.code, 200);
  assert.equal(second.exchange.buyer_confirmed_at, first.exchange.buyer_confirmed_at);
  assert.ok(second.exchange.seller_confirmed_at);
  assert.equal(second.exchange.status, "VERIFIED");
  assert.equal(second.exchange.handoff_available, false);
  assert.deepEqual(await state(id), { exchange: "VERIFIED", request: "COMPLETED", listing: "SOLD", reservation: null });
  await confirm(id, seller, buyerChallenge.code, 409);
  await request(`/purchase-exchanges/${id}/challenge`, buyer, 409, "POST", {});
  await request("/purchase-requests", outsider, 409, "POST", { listingId, offeredPrice: 25 });
  await request(`/listings/${listingId}`, buyer, 404);
  const marketplace = await request("/listings", buyer, 200);
  assert.equal(marketplace.listings.some((listing: { id: string }) => listing.id === listingId), false);
  for (const cookie of [buyer, seller]) {
    const history = await request("/purchase-exchanges", cookie, 200);
    assert.equal(history.exchanges.find((exchange: { id: string }) => exchange.id === id).status, "VERIFIED");
  }
  const { rows: events } = await pool.query(
    "SELECT event_type, actor_id, details FROM transaction_events WHERE purchase_request_id = $1",
    [requestId]
  );
  assert.deepEqual(new Set(events.map((event) => `${event.event_type}:${event.actor_id}`)), new Set([
    `PURCHASE_HANDOFF_CONFIRMED:${buyerId}`,
    `PURCHASE_HANDOFF_CONFIRMED:${sellerId}`,
    `PURCHASE_EXCHANGE_VERIFIED:${sellerId}`
  ]));
  assert.equal(events.length, 3);
  for (const event of events) assert.deepEqual(event.details, { session_id: id });
});

test("cancelled, disputed, and expired exchanges block confirmation and retain their reservation", async () => {
  for (const status of ["CANCELLED", "DISPUTED", "IN_PROGRESS"]) {
    const { id } = await acceptedPurchase();
    const { code } = await challenge(id, buyer);
    const expired = status === "IN_PROGRESS";
    await pool.query(
      "UPDATE exchange_sessions SET status = $2, expires_at = CASE WHEN $3 THEN now() ELSE NULL END WHERE id = $1",
      [id, status, expired]
    );
    await request(`/purchase-exchanges/${id}/challenge`, seller, expired ? 410 : 409, "POST", {});
    await confirm(id, seller, code, expired ? 410 : 409);
    assert.deepEqual(await state(id), { exchange: status, request: "ACCEPTED", listing: "ACTIVE", reservation: id });
  }
});

test("parallel scanner requests consume each code once and complete exactly one exchange", async () => {
  const { id } = await acceptedPurchase();
  const [buyerChallenge, sellerChallenge] = await Promise.all([challenge(id, buyer), challenge(id, seller)]);
  const submit = (cookie: string, code: string) => fetch(`${url}/purchase-exchanges/${id}/confirm`, {
    method: "POST",
    headers: { Cookie: cookie, "Content-Type": "application/json" },
    body: JSON.stringify({ code, handoffConfirmed: true })
  });
  const responses = await Promise.all([
    submit(buyer, sellerChallenge.code), submit(buyer, sellerChallenge.code),
    submit(seller, buyerChallenge.code), submit(seller, buyerChallenge.code)
  ]);
  assert.deepEqual(responses.map((response) => response.status).sort(), [200, 200, 409, 409]);
  const results = await Promise.all(responses.map((response) => response.json()));
  assert.deepEqual(results.filter((result) => result.success).map((result) => result.exchange.status).sort(), ["IN_PROGRESS", "VERIFIED"]);
  assert.deepEqual(await state(id), { exchange: "VERIFIED", request: "COMPLETED", listing: "SOLD", reservation: null });
  const { rowCount } = await pool.query(
    `SELECT 1 FROM exchange_confirmations WHERE session_id = $1 AND user_id IN ($2, $3)
     AND status = 'CONFIRMED' AND confirmed_at IS NOT NULL AND challenge_used_at IS NOT NULL`,
    [id, buyerId, sellerId]
  );
  assert.equal(rowCount, 2);
});

test("unreserved listings still support creation, editing, and removal", async () => {
  const { listing } = await request("/listings", seller, 201, "POST", {
    title: "Normal listing test", listing_type: "SELL", price: 24
  });
  listingIds.push(listing.id);
  const { listing: edited } = await request(`/listings/${listing.id}`, seller, 200, "PATCH", { price: 22 });
  assert.equal(Number(edited.price), 22);
  await request(`/listings/${listing.id}`, seller, 200, "DELETE");
  await request(`/listings/${listing.id}`, buyer, 404);
});

test("redemption limits count failed attempts across sessions and return Retry-After", async () => {
  const cookie = `tradeit_session=${(await createSession(rateTestUserId)).token}`;
  const anotherCookie = `tradeit_session=${(await createSession(rateTestUserId)).token}`;
  for (let attempt = 0; attempt < 30; attempt++) {
    await confirm(randomUUID(), cookie, "0123456789AB", 404);
  }
  const response = await fetch(`${url}/purchase-exchanges/${randomUUID()}/confirm`, {
    method: "POST",
    headers: { Cookie: anotherCookie, "Content-Type": "application/json" },
    body: JSON.stringify({ code: "0123456789AB", handoffConfirmed: true })
  });
  assert.equal(response.status, 429);
  assert.ok(Number(response.headers.get("Retry-After")) > 0);
  await confirm(randomUUID(), outsider, "0123456789AB", 404);
});
