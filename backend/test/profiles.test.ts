import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { Writable } from "node:stream";
import { after, before, test } from "node:test";
import express from "express";
import { pool } from "../src/config/db.js";
import authRoutes from "../src/routes/authRoutes.js";
import { createSession } from "../src/services/sessionService.js";

const member = randomUUID();
const legacy = randomUUID();
const other = randomUUID();
const userIds = [member, legacy, other];
const memberEmail = `${member}@example.test`;
const listingIds: string[] = [];
const uploaded: string[] = [];
const destroyed: string[] = [];
const pixel = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+xGJkAAAAASUVORK5CYII=", "base64");
let memberCookie: string;
let legacyCookie: string;
let otherCookie: string;
let base: string;
let failUpload = false;
let cloudName: string;
let restoreCloudinary: (() => void) | undefined;
let server: ReturnType<ReturnType<typeof express>["listen"]> | undefined;

before(async () => {
  await pool.query(
    `INSERT INTO users (id, email, password_hash)
     SELECT id, id || '@example.test', 'private-test-hash' FROM unnest($1::uuid[]) u(id)`,
    [userIds]
  );
  await pool.query("INSERT INTO profiles (user_id, display_name, bio) VALUES ($1, 'Market Seller', 'Original bio'), ($2, 'Other Member', NULL)", [member, other]);
  [memberCookie, legacyCookie, otherCookie] = await Promise.all(userIds.map(async (id) => `tradeit_session=${(await createSession(id)).token}`));

  process.env.CLOUDINARY_CLOUD_NAME ||= "test";
  process.env.CLOUDINARY_API_KEY ||= "test";
  process.env.CLOUDINARY_API_SECRET ||= "test";
  const { cloudinary } = await import("../src/config/cloudinary.js");
  cloudName = cloudinary.config().cloud_name!;
  const originalUpload = cloudinary.uploader.upload_stream;
  const originalDestroy = cloudinary.uploader.destroy;
  cloudinary.uploader.upload_stream = ((options, callback) => {
    const publicId = options.public_id!;
    assert.equal(options.overwrite, false);
    assert.equal(options.resource_type, "image");
    uploaded.push(publicId);
    return new Writable({
      write(_chunk, _encoding, done) { done(); },
      final(done) {
        if (failUpload) callback(new Error("stubbed upload failure"));
        else callback(undefined, {
          public_id: publicId,
          secure_url: `https://res.cloudinary.com/${cloudName}/image/upload/v123/${publicId}.png`
        });
        done();
      }
    });
  }) as typeof originalUpload;
  cloudinary.uploader.destroy = (async (publicId: string) => {
    destroyed.push(publicId);
    return { result: "ok" };
  }) as typeof originalDestroy;
  restoreCloudinary = () => {
    cloudinary.uploader.upload_stream = originalUpload;
    cloudinary.uploader.destroy = originalDestroy;
  };

  const { default: profileRoutes, publicProfileRoutes } = await import("../src/routes/profileRoutes.js");
  const app = express();
  app.use(express.json());
  app.use("/api/auth", authRoutes);
  app.use("/api/profile", profileRoutes);
  app.use("/api/profiles", publicProfileRoutes);
  app.use("/api/listings", (await import("../src/routes/listingRoutes.js")).default);
  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
});

after(async () => {
  try {
    if (server) await new Promise<void>((resolve, reject) => server!.close((error) => error ? reject(error) : resolve()));
    restoreCloudinary?.();
    await pool.query("DELETE FROM listing_images WHERE listing_id = ANY($1::uuid[])", [listingIds]);
    await pool.query("DELETE FROM listings WHERE id = ANY($1::uuid[])", [listingIds]);
    await pool.query("DELETE FROM users WHERE id = ANY($1::uuid[])", [userIds]);
  } finally {
    await pool.end();
  }
});

function call(path: string, cookie = "", method = "GET", body?: object) {
  return fetch(`${base}${path}`, {
    method,
    headers: { Cookie: cookie, ...(body && { "Content-Type": "application/json" }) },
    ...(body && { body: JSON.stringify(body) })
  });
}

async function expectResponse(response: Response, status: number) {
  const body = await response.json();
  assert.equal(response.status, status, body.message);
  return body;
}

function upload(cookie: string, buffer = pixel, mime = "image/png", field = "avatar", clientField = false) {
  const form = new FormData();
  form.append(field, new Blob([buffer], { type: mime }), "../../client-filename.png");
  if (clientField) form.append("public_id", "tradeit/listings/do-not-delete");
  return fetch(`${base}/profile/me/avatar`, { method: "POST", headers: { Cookie: cookie }, body: form });
}

async function listing(status: "ACTIVE" | "REMOVED" | "SOLD") {
  const id = randomUUID();
  await pool.query(
    `INSERT INTO listings (id, owner_id, title, listing_type, status, price)
     VALUES ($1, $2, 'Profile test listing', 'SELL', $3, 12)`, [id, member, status]
  );
  listingIds.push(id);
  return id;
}

test("registration creates a profile and the signed-in profile exposes only its own email", async () => {
  const email = `${randomUUID()}@example.test`;
  const { user } = await expectResponse(await call("/auth/register", "", "POST", {
    email, name: "New Trader", password: "test-password-123"
  }), 201);
  userIds.push(user.id);
  const { rows: [stored] } = await pool.query("SELECT display_name FROM profiles WHERE user_id = $1", [user.id]);
  assert.equal(stored.display_name, "New Trader");

  const response = await call("/profile/me", memberCookie);
  assert.equal(response.headers.get("cache-control"), "no-store");
  const account = await expectResponse(response, 200);
  assert.deepEqual(Object.keys(account).sort(), ["email", "profile", "success"]);
  assert.equal(account.email, memberEmail);
  assert.equal(account.profile.display_name, "Market Seller");
  assert.ok(Date.parse(account.profile.member_since));
  await expectResponse(await call("/profile/me"), 401);
  await expectResponse(await call("/profile/me", "tradeit_session=invalid"), 401);
});

test("authorizes profile updates to the current account and validates allowed fields", async () => {
  await expectResponse(await call("/profile/me", "", "PATCH", { displayName: "Blocked" }), 401);
  for (const body of [{}, { displayName: "" }, { displayName: "a".repeat(101) }, { bio: "a".repeat(501) },
    { displayName: "A\nB" }, { bio: "Text\0" }, { avatar_url: "https://example.test/photo.png" },
    { user_id: member, displayName: "Impersonation" }, { email: "private@example.test" }]) {
    await expectResponse(await call("/profile/me", otherCookie, "PATCH", body), 400);
  }
  const updated = await expectResponse(await call("/profile/me", memberCookie, "PATCH", { displayName: "  Market Finder  ", bio: " New bio " }), 200);
  assert.equal(updated.profile.display_name, "Market Finder");
  assert.equal(updated.profile.bio, "New bio");
  assert.equal((await expectResponse(await call("/profile/me", otherCookie), 200)).profile.display_name, "Other Member");
  const cleared = await expectResponse(await call("/profile/me", memberCookie, "PATCH", { bio: "" }), 200);
  assert.equal(cleared.profile.bio, null);
  assert.equal(cleared.profile.display_name, "Market Finder");
});

test("older accounts can read and initialize a profile without using their email as the display name", async () => {
  const own = await expectResponse(await call("/profile/me", legacyCookie), 200);
  assert.equal(own.profile.display_name, "TradeIt member");
  const { profile } = await expectResponse(await call(`/profiles/${legacy}`), 200);
  assert.equal(profile.display_name, "TradeIt member");
  assert.equal(Object.hasOwn(profile, "email"), false);
  const saved = await expectResponse(await call("/profile/me", legacyCookie, "PATCH", { bio: "Legacy account bio" }), 200);
  assert.equal(saved.profile.bio, "Legacy account bio");
  assert.equal(saved.profile.member_since, own.profile.member_since);
  assert.equal((await pool.query("SELECT 1 FROM profiles WHERE user_id = $1", [legacy])).rowCount, 1);
});

test("public profiles expose only intentional fields and active listings with ordered photos", async () => {
  const active = await listing("ACTIVE");
  const removed = await listing("REMOVED");
  await listing("SOLD");
  await pool.query("INSERT INTO listing_images (listing_id, image_url, position, cloudinary_public_id) VALUES ($1, 'https://example.test/photo.png', 0, 'private-provider-id')", [active]);
  const publicPage = await expectResponse(await call(`/profiles/${member}`), 200);
  assert.deepEqual(Object.keys(publicPage).sort(), ["listings", "profile", "success"]);
  assert.deepEqual(Object.keys(publicPage.profile).sort(), ["avatar_url", "bio", "display_name", "member_since", "user_id"]);
  assert.equal(publicPage.profile.display_name, "Market Finder");
  assert.deepEqual(publicPage.listings.map((item: { id: string }) => item.id), [active]);
  assert.deepEqual(Object.keys(publicPage.listings[0].images[0]).sort(), ["id", "image_url", "position"]);
  assert.equal(publicPage.listings[0].images[0].image_url, "https://example.test/photo.png");

  const { listings } = await expectResponse(await call("/listings"), 200);
  const card = listings.find((item: { id: string }) => item.id === active);
  assert.equal(card.seller_display_name, "Market Finder");
  assert.equal(card.owner_id, member);
  const detail = await expectResponse(await call(`/listings/${active}`), 200);
  assert.equal(detail.listing.seller_display_name, card.seller_display_name);
  await expectResponse(await call(`/listings/${removed}`), 404);
  await expectResponse(await call("/profiles/invalid"), 400);
  await expectResponse(await call(`/profiles/${randomUUID()}`), 404);
});

test("avatar upload checks authentication, file size, declared MIME, image bytes and multipart fields", async () => {
  await expectResponse(await upload(""), 401);
  await expectResponse(await call("/profile/me/avatar", memberCookie, "POST", { avatar_url: "https://example.test/photo.png" }), 415);
  await expectResponse(await upload(memberCookie, pixel, "image/png", "wrong-field"), 400);
  await expectResponse(await upload(memberCookie, pixel, "image/png", "avatar", true), 400);
  await expectResponse(await upload(memberCookie, Buffer.from("fake png content"), "image/png"), 415);
  await expectResponse(await upload(memberCookie, pixel, "image/jpeg"), 415);
  await expectResponse(await upload(memberCookie, Buffer.alloc(5 * 1024 * 1024 + 1)), 413);
  assert.deepEqual(uploaded, []);
});

test("avatar replacement uses server-generated IDs and cleans up only its own previous image", async () => {
  const unrelatedId = `tradeit/avatars/${other}/${randomUUID()}`;
  const unrelatedUrl = `https://res.cloudinary.com/${cloudName}/image/upload/v123/${unrelatedId}.png`;
  await pool.query("UPDATE profiles SET avatar_url = $2 WHERE user_id = $1", [member, unrelatedUrl]);

  const first = (await expectResponse(await upload(memberCookie), 200)).profile.avatar_url;
  const firstId = uploaded.at(-1)!;
  assert.ok(firstId.startsWith(`tradeit/avatars/${member}/`));
  assert.ok(first.includes(`${firstId}.png`));
  assert.deepEqual(destroyed, []);

  failUpload = true;
  try {
    await expectResponse(await upload(memberCookie), 502);
  } finally {
    failUpload = false;
  }
  assert.equal((await expectResponse(await call("/profile/me", memberCookie), 200)).profile.avatar_url, first);
  assert.deepEqual(destroyed, [uploaded.at(-1)]);

  const second = (await expectResponse(await upload(memberCookie), 200)).profile.avatar_url;
  assert.notEqual(first, second);
  assert.ok(destroyed.includes(firstId));
  assert.equal(destroyed.includes(unrelatedId), false);
  assert.equal((await expectResponse(await call(`/profiles/${member}`), 200)).profile.avatar_url, second);

  const replacements = await Promise.all([upload(memberCookie), upload(memberCookie)]);
  const responses = await Promise.all(replacements.map((response) => expectResponse(response, 200)));
  const current = (await expectResponse(await call("/profile/me", memberCookie), 200)).profile.avatar_url;
  assert.ok(responses.some((response) => response.profile.avatar_url === current));
  const currentId = uploaded.find((id) => current.includes(`${id}.png`));
  assert.ok(currentId);
  assert.equal(destroyed.includes(currentId), false);
  assert.equal(destroyed.length, uploaded.length - 1);
});
