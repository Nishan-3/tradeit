import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import type { Express } from "express";
import { pool } from "../src/config/db.js";
import { createSession, revokeSession } from "../src/services/sessionService.js";

const seller = randomUUID();
const buyer = randomUUID();
const outsider = randomUUID();
const rateUser = randomUUID();
const users = [seller, buyer, outsider, rateUser];
const listings: string[] = [];
const origin = "http://localhost:5173";
let server: ReturnType<Express["listen"]> | undefined;
let endpoint: string;
let sellerCookie: string;
let buyerCookie: string;
let outsiderCookie: string;
let rateCookie: string;

before(async () => {
  await pool.query(
    `INSERT INTO users (id, email, password_hash)
     SELECT id, id || '@example.test', 'test' FROM unnest($1::uuid[]) AS u(id)`, [users]
  );
  await pool.query(
    "INSERT INTO profiles (user_id, display_name, avatar_url) VALUES ($1, 'Private Seller', 'https://example.test/avatar.png'), ($2, 'Private Buyer', NULL)",
    [seller, buyer]
  );
  [sellerCookie, buyerCookie, outsiderCookie, rateCookie] = await Promise.all(users.map(async (id) =>
    `tradeit_session=${(await createSession(id)).token}`));
  process.env.APP_ORIGINS = origin;
  process.env.CLOUDINARY_CLOUD_NAME ||= "test";
  process.env.CLOUDINARY_API_KEY ||= "test";
  process.env.CLOUDINARY_API_SECRET ||= "test";
  const { createApp } = await import("../src/app.js");
  server = createApp().listen(0, "127.0.0.1");
  await once(server, "listening");
  endpoint = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/conversations`;
});

after(async () => {
  try {
    if (server) await new Promise<void>((resolve, reject) => server!.close((error) => error ? reject(error) : resolve()));
    await pool.query("DELETE FROM conversations WHERE first_user_id = ANY($1::uuid[]) OR second_user_id = ANY($1::uuid[])", [users]);
    await pool.query("DELETE FROM listing_images WHERE listing_id = ANY($1::uuid[])", [listings]);
    await pool.query("DELETE FROM listings WHERE id = ANY($1::uuid[])", [listings]);
    await pool.query("DELETE FROM users WHERE id = ANY($1::uuid[])", [users]);
  } finally {
    await pool.end();
  }
});

async function listing(status = "ACTIVE") {
  const id = randomUUID();
  await pool.query(
    "INSERT INTO listings (id, owner_id, title, status, listing_type, price) VALUES ($1, $2, 'Test keyboard', $3, 'BOTH', 40)",
    [id, seller, status]
  );
  listings.push(id);
  return id;
}

function request(path: string, cookie: string, body?: object, headers: Record<string, string> = {}) {
  return fetch(`${endpoint}${path}`, {
    method: body ? "POST" : "GET",
    headers: { Cookie: cookie, ...(body && { Origin: origin, "X-TradeIt-Request": "1", "Content-Type": "application/json" }), ...headers },
    ...(body && { body: JSON.stringify(body) })
  });
}

async function expectResponse(response: Response, status: number) {
  const body = await response.json();
  assert.equal(response.status, status, body.message);
  assert.equal(response.headers.get("Cache-Control"), "no-store");
  return body;
}

function start(listingId: string, cookie = buyerCookie) {
  return request("", cookie, { listingId });
}

async function open(listingId: string, cookie = buyerCookie) {
  const { conversation } = await expectResponse(await start(listingId, cookie), 201);
  return conversation.id as string;
}

function send(id: string, cookie: string, body: string) {
  return request(`/${id}/messages`, cookie, { body });
}

test("authenticated listing contact validates ownership and reuses an existing conversation", async () => {
  const listingId = await listing();
  await expectResponse(await start(listingId, ""), 401);
  await expectResponse(await start(listingId, sellerCookie), 400);
  await expectResponse(await start("invalid", buyerCookie), 400);
  await expectResponse(await start(randomUUID()), 404);
  await expectResponse(await start(await listing("SOLD")), 409);
  await expectResponse(await request("", buyerCookie, { listingId, senderId: outsider }), 400);
  await expectResponse(await request("", buyerCookie, { listingId }, { Origin: "https://untrusted.example" }), 403);
  await expectResponse(await request("", buyerCookie, { listingId }, { "X-TradeIt-Request": "" }), 403);
  const id = await open(listingId);
  assert.equal((await expectResponse(await start(listingId), 200)).conversation.id, id);
  assert.notEqual(await open(await listing()), id);
  assert.notEqual(await open(listingId, outsiderCookie), id);
});

test("concurrent starts create one canonical listing conversation", async () => {
  const listingId = await listing();
  const responses = await Promise.all(Array.from({ length: 8 }, () => start(listingId)));
  assert.equal(responses.filter((response) => response.status === 201).length, 1);
  const data = await Promise.all(responses.map((response) => expectResponse(response, response.status === 201 ? 201 : 200)));
  assert.equal(new Set(data.map((entry) => entry.conversation.id)).size, 1);
  const { rowCount } = await pool.query("SELECT id FROM conversations WHERE listing_id = $1", [listingId]);
  assert.equal(rowCount, 1);
});

test("only participants can read and send, and inbox metadata uses public profile fields", async () => {
  const listingId = await listing();
  await pool.query(
    "INSERT INTO listing_images (listing_id, image_url, position) VALUES ($1, 'https://example.test/item.png', 0)", [listingId]
  );
  const id = await open(listingId);
  const path = `/${id}/messages`;
  await expectResponse(await request(path, ""), 401);
  await expectResponse(await send(id, "", "blocked"), 401);
  const denied = await expectResponse(await request(path, outsiderCookie), 404);
  const missing = await expectResponse(await request(`/${randomUUID()}/messages`, outsiderCookie), 404);
  assert.deepEqual(denied, missing);
  await expectResponse(await send(id, outsiderCookie, "blocked"), 404);
  await expectResponse(await request(path, buyerCookie, { body: "Impersonation", senderId: seller }), 400);
  for (const body of ["", " \t\n ", "x".repeat(2001), "bad\u0000text"]) {
    await expectResponse(await send(id, buyerCookie, body), 400);
  }
  const sent = await expectResponse(await send(id, buyerCookie, "  Is this <b>still available</b>?  "), 201);
  assert.equal(sent.message.body, "Is this <b>still available</b>?");
  assert.equal(sent.message.is_mine, true);
  const sellerThread = await expectResponse(await request(path, sellerCookie), 200);
  assert.equal(sellerThread.messages[0].is_mine, false);
  assert.equal(sellerThread.messages[0].id, sent.message.id);
  const inbox = await expectResponse(await request("", buyerCookie), 200);
  const summary = inbox.conversations.find((entry: { id: string }) => entry.id === id);
  assert.equal(summary.participant_name, "Private Seller");
  assert.equal(summary.participant_avatar_url, "https://example.test/avatar.png");
  assert.equal(summary.listing_image_url, "https://example.test/item.png");
  assert.equal(summary.last_message, sent.message.body);
  assert.ok(summary.last_message_at);
  assert.equal(Object.hasOwn(summary, "email"), false);
  assert.equal(inbox.conversations[0].id, id);
  const outsiderInbox = await expectResponse(await request("", outsiderCookie), 200);
  assert.equal(outsiderInbox.conversations.some((entry: { id: string }) => entry.id === id), false);

  const session = await createSession(buyer);
  await revokeSession(session.token);
  const revoked = `tradeit_session=${session.token}`;
  await expectResponse(await request(path, revoked), 401);
  await expectResponse(await send(id, revoked, "blocked"), 401);
});

test("thread cursors are stable across concurrent sends and preserve deleted listing history", async () => {
  const listingId = await listing();
  const id = await open(listingId);
  const responses = await Promise.all([
    send(id, buyerCookie, "first from buyer"), send(id, sellerCookie, "first from seller"),
    send(id, sellerCookie, "second from seller"), send(id, buyerCookie, "second from buyer")
  ]);
  for (const response of responses) await expectResponse(response, 201);

  const path = `/${id}/messages`;
  const latest = await expectResponse(await request(`${path}?limit=2`, buyerCookie), 200);
  assert.deepEqual(latest.messages.map((message: { id: string }) => message.id), ["3", "4"]);
  assert.equal(latest.hasMore, true);
  const older = await expectResponse(await request(`${path}?before=3&limit=2`, buyerCookie), 200);
  assert.deepEqual(older.messages.map((message: { id: string }) => message.id), ["1", "2"]);
  assert.equal(older.hasMore, false);
  const newer = await expectResponse(await request(`${path}?after=2&limit=1`, buyerCookie), 200);
  assert.deepEqual(newer.messages.map((message: { id: string }) => message.id), ["3"]);
  assert.equal(newer.hasMore, true);
  await expectResponse(await request(`${path}?before=0`, buyerCookie), 400);
  await expectResponse(await request(`${path}?before=9223372036854775808`, buyerCookie), 400);
  await expectResponse(await request(`${path}?before=3&after=2`, buyerCookie), 400);
  await pool.query("UPDATE listings SET status = 'REMOVED' WHERE id = $1", [listingId]);
  assert.equal((await expectResponse(await start(listingId), 200)).conversation.id, id);
  await pool.query("DELETE FROM listings WHERE id = $1", [listingId]);
  const withoutListing = await expectResponse(await request(path, sellerCookie), 200);
  assert.equal(withoutListing.conversation.listing_id, null);
  assert.equal(withoutListing.conversation.listing_title, "Test keyboard");
  assert.equal(withoutListing.messages.length, 4);
  await expectResponse(await send(id, sellerCookie, "Still able to reply"), 201);
});

test("message quota is account-wide across sessions and returns standard retry headers", async () => {
  const id = await open(await listing(), rateCookie);
  const second = await open(await listing(), rateCookie);
  for (let index = 0; index < 30; index++) await expectResponse(await send(id, rateCookie, "Quota check"), 201);
  const session = await createSession(rateUser);
  const limited = await send(second, `tradeit_session=${session.token}`, "Over limit");
  assert.equal(limited.headers.get("RateLimit-Remaining"), "0");
  assert.ok(Number(limited.headers.get("Retry-After")) > 0);
  await expectResponse(limited, 429);
  await expectResponse(await send(second, sellerCookie, "The other participant can still reply"), 201);
});
