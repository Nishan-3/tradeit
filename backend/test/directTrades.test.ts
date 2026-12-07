import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { Writable } from "node:stream";
import { after, before, test } from "node:test";
import express from "express";
import { pool } from "../src/config/db.js";
import authRoutes from "../src/routes/authRoutes.js";
import { requireAuth } from "../src/middleware/requireAuth.js";
import purchaseExchangeRoutes, { tradeExchangeRoutes } from "../src/routes/purchaseExchangeRoutes.js";
import purchaseRequestRoutes from "../src/routes/purchaserequestRoutes.js";
import tradeOfferRoutes from "../src/routes/tradeOfferRoutes.js";
import { createSession } from "../src/services/sessionService.js";

const users = [randomUUID(), randomUUID(), randomUUID(), randomUUID()];
const [senderId, recipientId, outsiderId, fourthId] = users as [string, string, string, string];
const listings: string[] = [];
const fixtureIds: string[] = [];
let sender: string;
let recipient: string;
let outsider: string;
let fourth: string;
let endpoint: string;
let restoreCloudinary: (() => void) | undefined;
let server: ReturnType<ReturnType<typeof express>["listen"]> | undefined;

before(async () => {
  await pool.query(
    `INSERT INTO users (id, email, password_hash)
     SELECT id, id || '@example.test', 'test' FROM unnest($1::uuid[]) AS u(id)`, [users]
  );
  await pool.query(
    "INSERT INTO profiles (user_id, display_name) VALUES ($1, 'Test Proposer'), ($2, 'Test Recipient')",
    [senderId, recipientId]
  );
  [sender, recipient, outsider, fourth] = await Promise.all(users.map(async (id) =>
    `tradeit_session=${(await createSession(id)).token}`));

  process.env.CLOUDINARY_CLOUD_NAME ||= "test";
  process.env.CLOUDINARY_API_KEY ||= "test";
  process.env.CLOUDINARY_API_SECRET ||= "test";
  const { cloudinary } = await import("../src/config/cloudinary.js");
  // Exercise the multipart endpoint with the provider boundary stubbed.
  const originalUpload = cloudinary.uploader.upload_stream;
  const originalDestroy = cloudinary.uploader.destroy;
  cloudinary.uploader.upload_stream = ((_options, callback) => new Writable({
    write(_chunk, _encoding, done) { done(); },
    final(done) {
      callback(undefined, { secure_url: "https://example.test/trade-photo.png", public_id: "test/trade-photo" });
      done();
    }
  })) as typeof originalUpload;
  cloudinary.uploader.destroy = (async () => ({ result: "ok" })) as typeof originalDestroy;
  restoreCloudinary = () => {
    cloudinary.uploader.upload_stream = originalUpload;
    cloudinary.uploader.destroy = originalDestroy;
  };

  const app = express();
  app.use("/api/purchase-exchanges", purchaseExchangeRoutes);
  app.use("/api/trade-exchanges", tradeExchangeRoutes);
  app.use(express.json());
  app.use("/api/trade-offers", tradeOfferRoutes);
  app.use("/api/purchase-requests", purchaseRequestRoutes);
  app.use("/api/listings", (await import("../src/routes/listingRoutes.js")).default);
  app.use("/api/auth", authRoutes);
  app.get("/api/auth/me", requireAuth, (req, res) => { res.json({ userId: req.authUserId }); });
  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  endpoint = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
});

after(async () => {
  try {
    if (server) await new Promise<void>((resolve, reject) => server!.close((error) => error ? reject(error) : resolve()));
    restoreCloudinary?.();
    const tradeIds = "SELECT offer_id FROM trade_offer_items WHERE listing_id = ANY($1::uuid[])";
    const purchaseIds = "SELECT id FROM purchase_requests WHERE listing_id = ANY($1::uuid[])";
    const subjects = `trade_offer_id IN (${tradeIds}) OR purchase_request_id IN (${purchaseIds})`;
    await pool.query(`DELETE FROM transaction_events WHERE ${subjects}`, [listings]);
    await pool.query(`DELETE FROM exchange_confirmations WHERE session_id IN (SELECT id FROM exchange_sessions WHERE ${subjects})`, [listings]);
    await pool.query("DELETE FROM listing_reservations WHERE listing_id = ANY($1::uuid[])", [listings]);
    await pool.query(`DELETE FROM exchange_sessions WHERE ${subjects}`, [listings]);
    await pool.query(`DELETE FROM trade_offers WHERE id IN (${tradeIds})`, [listings]);
    await pool.query("DELETE FROM listing_images WHERE listing_id = ANY($1::uuid[])", [listings]);
    await pool.query(`DELETE FROM purchase_requests WHERE id IN (${purchaseIds})`, [listings]);
    await pool.query("DELETE FROM listings WHERE id = ANY($1::uuid[])", [listings]);
    await pool.query("DELETE FROM users WHERE id = ANY($1::uuid[])", [[...users, ...fixtureIds]]);
  } finally {
    await pool.end();
  }
});

async function listing(owner: string, type = "TRADE", status = "ACTIVE") {
  const id = randomUUID();
  await pool.query(
    "INSERT INTO listings (id, owner_id, title, listing_type, status, price) VALUES ($1, $2, $3, $4, $5, $6)",
    [id, owner, `Test item ${id}`, type, status, type === "TRADE" ? null : 42]
  );
  listings.push(id);
  return id;
}

function call(path: string, cookie: string, method = "GET", body?: object) {
  return fetch(`${endpoint}${path}`, {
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

function offer(offeredListingId: string, requestedListingId: string, cookie = sender) {
  return call("/trade-offers", cookie, "POST", { offeredListingId, requestedListingId });
}

async function createOffer(offered: string, requested: string, cookie = sender) {
  const result = await expectResponse(await offer(offered, requested, cookie), 201);
  return result.tradeOffer.id as string;
}

function decide(id: string, action: "accept" | "reject" | "withdraw", cookie = recipient) {
  return call(`/trade-offers/${id}/${action}`, cookie, "PATCH");
}

async function pair() {
  const offered = await listing(senderId);
  const requested = await listing(recipientId, "BOTH");
  return { offered, requested };
}

async function purchased(listingId: string) {
  const body = await expectResponse(await call("/purchase-requests", outsider, "POST", { listingId, offeredPrice: 20 }), 201);
  return body.purchaseRequest.id as string;
}

async function acceptedTrade() {
  const { offered, requested } = await pair();
  const id = await createOffer(offered, requested);
  const { exchangeSessionId } = await expectResponse(await decide(id, "accept"), 200);
  return { id, session: exchangeSessionId as string, offered, requested };
}

async function listingStates(ids: string[]) {
  const { rows } = await pool.query(
    `SELECT l.id, l.status, lr.session_id FROM listings l
     LEFT JOIN listing_reservations lr ON lr.listing_id = l.id WHERE l.id = ANY($1::uuid[]) ORDER BY l.id`,
    [ids]
  );
  return rows.map(({ status, session_id }) => [status, session_id]);
}

function challenge(id: string, cookie: string) {
  return call(`/trade-exchanges/${id}/challenge`, cookie, "POST", {});
}

function confirm(id: string, cookie: string, code: string, handoffConfirmed = true) {
  return call(`/trade-exchanges/${id}/confirm`, cookie, "POST", { code, handoffConfirmed });
}

test("auth, upload, listing reads, and participant-only direct offer details", async () => {
  const email = `${randomUUID()}@example.test`;
  const password = "test-account-password";
  const registration = await expectResponse(await call("/auth/register", "", "POST", { email, name: "Trade tester", password }), 201);
  fixtureIds.push(registration.user.id);
  const login = await call("/auth/login", "", "POST", { email, password });
  await expectResponse(login, 200);
  const sessionCookie = login.headers.get("set-cookie")!;
  assert.match(sessionCookie, /HttpOnly/i);
  await expectResponse(await call("/auth/me", sessionCookie.split(";")[0]!), 200);
  await expectResponse(await call("/trade-offers/incoming", ""), 401);

  const { offered, requested } = await pair();
  const image = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+xGJkAAAAASUVORK5CYII=", "base64");
  const form = new FormData();
  form.append("images", new Blob([image], { type: "image/png" }), "pixel.png");
  const upload = await fetch(`${endpoint}/listings/${offered}/images`, { method: "POST", headers: { Cookie: sender }, body: form });
  const { images } = await expectResponse(upload, 201);
  assert.equal(images[0].image_url, "https://example.test/trade-photo.png");
  const { listing: readListing } = await expectResponse(await call(`/listings/${offered}`, outsider), 200);
  assert.equal(readListing.images[0].image_url, images[0].image_url);

  const { tradeOffer } = await expectResponse(await offer(offered, requested), 201);
  assert.equal(tradeOffer.status, "PENDING");
  assert.equal(tradeOffer.sender_name, "Test Proposer");
  assert.equal(tradeOffer.recipient_name, "Test Recipient");
  assert.deepEqual(tradeOffer.offered_item.images, [images[0].image_url]);
  assert.equal(tradeOffer.requested_item.id, requested);
  assert.equal(typeof tradeOffer.updated_at, "string");
  await expectResponse(await call(`/trade-offers/${tradeOffer.id}`, outsider), 404);
  for (const [direction, cookie] of [["incoming", recipient], ["outgoing", sender]] as const) {
    const { tradeOffers } = await expectResponse(await call(`/trade-offers/${direction}`, cookie), 200);
    assert.ok(tradeOffers.some((entry: { id: string }) => entry.id === tradeOffer.id));
    assert.deepEqual((await expectResponse(await call(`/trade-offers/${tradeOffer.id}`, cookie), 200)).tradeOffer, tradeOffer);
  }
});

test("creation rejects invalid IDs, ownership, unavailable items and concurrent duplicate pairs", async () => {
  const { offered, requested } = await pair();
  await expectResponse(await offer(offered, requested, ""), 401);
  await expectResponse(await offer("invalid", requested), 400);
  await expectResponse(await offer(offered, offered.toUpperCase()), 400);
  await expectResponse(await offer(offered, randomUUID()), 404);
  await expectResponse(await offer(offered, requested, outsider), 403);
  await expectResponse(await offer(offered, await listing(senderId)), 403);
  await expectResponse(await offer(await listing(senderId, "SELL"), requested), 409);
  await expectResponse(await offer(offered, await listing(recipientId, "SELL")), 409);
  for (const status of ["REMOVED", "SOLD", "TRADED", "RESERVED"]) {
    await expectResponse(await offer(offered, await listing(recipientId, "TRADE", status)), 409);
  }
  const responses = await Promise.all([offer(offered, requested), offer(offered, requested), offer(requested, offered, recipient)]);
  assert.deepEqual(responses.map((response) => response.status).sort(), [201, 409, 409]);
  await Promise.all(responses.map((response) => response.json()));
});

test("only the recipient can decide, and only the proposer can withdraw pending offers", async () => {
  const { offered, requested } = await pair();
  const initial = await createOffer(offered, requested);
  await expectResponse(await decide(initial, "accept", ""), 401);
  await expectResponse(await decide("invalid", "accept"), 400);
  await expectResponse(await decide(initial, "accept", outsider), 403);
  await expectResponse(await decide(initial, "reject", sender), 403);
  await expectResponse(await decide(initial, "withdraw", recipient), 403);
  assert.equal((await expectResponse(await decide(initial, "reject"), 200)).tradeOffer.status, "REJECTED");
  await expectResponse(await decide(initial, "reject"), 409);
  const next = await createOffer(offered, requested);
  assert.equal((await expectResponse(await decide(next, "withdraw", sender), 200)).tradeOffer.status, "CANCELLED");
  await expectResponse(await decide(next, "accept"), 409);
  assert.deepEqual(await listingStates([offered, requested]), [["ACTIVE", null], ["ACTIVE", null]]);
});

test("acceptance locks and reserves both items, and closes competing purchases and trades", async () => {
  const offered = await listing(senderId, "BOTH");
  const requested = await listing(recipientId, "BOTH");
  const other = await listing(outsiderId, "BOTH");
  const first = await createOffer(offered, requested);
  const competingOffered = await createOffer(other, offered, outsider);
  const competingRequested = await createOffer(other, requested, outsider);
  const pendingPurchaseIds = [await purchased(offered), await purchased(requested)];

  const { tradeOffer, exchangeSessionId } = await expectResponse(await decide(first, "accept"), 200);
  assert.equal(tradeOffer.status, "ACCEPTED");
  assert.deepEqual(await listingStates([offered, requested]), [["ACTIVE", exchangeSessionId], ["ACTIVE", exchangeSessionId]]);
  await expectResponse(await decide(first, "accept"), 409);
  await expectResponse(await call(`/listings/${requested}`, recipient, "DELETE"), 409);
  await expectResponse(await offer(other, requested, outsider), 409);
  await expectResponse(await offer(offered, other), 409);
  const choices = await expectResponse(await call("/trade-offers/eligible-listings", sender), 200);
  assert.equal(choices.listings.some((item: { id: string }) => item.id === offered), false);
  for (const competing of [competingOffered, competingRequested]) {
    assert.equal((await expectResponse(await call(`/trade-offers/${competing}`, outsider), 200)).tradeOffer.status, "REJECTED");
  }
  const { rows } = await pool.query("SELECT status FROM purchase_requests WHERE id = ANY($1::uuid[])", [pendingPurchaseIds]);
  assert.deepEqual(rows.map(({ status }) => status), ["REJECTED", "REJECTED"]);
});

test("acceptance rechecks listing eligibility and serializes with competing trades and purchases", async () => {
  const ineligible = await pair();
  const edited = await createOffer(ineligible.offered, ineligible.requested);
  await pool.query("UPDATE listings SET listing_type = 'SELL' WHERE id = $1", [ineligible.requested]);
  await expectResponse(await decide(edited, "accept"), 409);

  const { offered, requested } = await pair();
  const competingItem = await listing(outsiderId);
  const first = await createOffer(offered, requested);
  const second = await createOffer(competingItem, requested, outsider);
  const decisions = await Promise.all([decide(first, "accept"), decide(second, "accept")]);
  assert.deepEqual(decisions.map((response) => response.status).sort(), [200, 409]);
  await Promise.all(decisions.map((response) => response.json()));
  const tradeStates = await listingStates([offered, requested, competingItem]);
  assert.equal(tradeStates.filter(([, reserved]) => reserved).length, 2);

  const race = await pair();
  const tradeId = await createOffer(race.offered, race.requested);
  const purchaseId = await purchased(race.requested);
  const results = await Promise.all([
    decide(tradeId, "accept"), call(`/purchase-requests/${purchaseId}/accept`, recipient, "PATCH")
  ]);
  assert.deepEqual(results.map((response) => response.status).sort(), [200, 409]);
  await Promise.all(results.map((response) => response.json()));
  const { rows } = await pool.query(
    `SELECT id FROM exchange_sessions WHERE trade_offer_id = $1 OR purchase_request_id = $2`, [tradeId, purchaseId]
  );
  assert.equal(rows.length, 1);
  const states = await listingStates([race.offered, race.requested]);
  assert.equal(states.filter(([, reserved]) => reserved).length, results[0]!.ok ? 2 : 1);

  const purchaseFirst = await pair();
  const superseded = await createOffer(purchaseFirst.offered, purchaseFirst.requested);
  const winningPurchase = await purchased(purchaseFirst.requested);
  await expectResponse(await call(`/purchase-requests/${winningPurchase}/accept`, recipient, "PATCH"), 200);
  assert.equal((await expectResponse(await call(`/trade-offers/${superseded}`, sender), 200)).tradeOffer.status, "REJECTED");
});

test("disjoint acceptances close shared competing offers without deadlocking", async () => {
  const a = await listing(senderId);
  const b = await listing(recipientId);
  const c = await listing(outsiderId);
  const d = await listing(fourthId);
  const left = await createOffer(a, b);
  const right = await createOffer(c, d, outsider);
  const crossA = await createOffer(a, c);
  const crossB = await createOffer(b, d, recipient);
  const accepted = await Promise.all([decide(left, "accept"), decide(right, "accept", fourth)]);
  for (const response of accepted) await expectResponse(response, 200);
  for (const [id, cookie] of [[crossA, sender], [crossB, recipient]] as const) {
    assert.equal((await expectResponse(await call(`/trade-offers/${id}`, cookie), 200)).tradeOffer.status, "REJECTED");
  }
});

test("trade codes are participant-bound and the second handoff trades both items with audit history", async () => {
  const { id, session, offered, requested } = await acceptedTrade();
  const other = await acceptedTrade();
  for (const [cookie, role] of [[sender, "proposer"], [recipient, "recipient"]] as const) {
    const { exchanges } = await expectResponse(await call("/trade-exchanges", cookie), 200);
    const exchange = exchanges.find((entry: { id: string }) => entry.id === session);
    assert.equal(exchange.role, role);
    assert.equal(exchange.handoff_available, true);
  }
  const outsideView = await expectResponse(await call("/trade-exchanges", outsider), 200);
  assert.equal(outsideView.exchanges.some((exchange: { id: string }) => exchange.id === session), false);
  await expectResponse(await challenge(session, outsider), 404);
  await expectResponse(await challenge(session, ""), 401);
  const expired = (await expectResponse(await challenge(session, sender), 200)).challenge;
  await pool.query("UPDATE exchange_confirmations SET expires_at = now() - interval '1 second' WHERE session_id = $1", [session]);
  await expectResponse(await confirm(session, recipient, expired.code), 410);
  const firstCode = (await expectResponse(await challenge(session, sender), 200)).challenge.code;
  await expectResponse(await confirm(session, recipient, expired.code), 400);
  await expectResponse(await confirm(session, outsider, firstCode), 404);
  await expectResponse(await confirm(session, sender, firstCode), 400);
  await expectResponse(await confirm(other.session, recipient, firstCode), 400);
  await expectResponse(await confirm(session, recipient, firstCode, false), 400);
  await expectResponse(await call(`/purchase-exchanges/${session}/confirm`, recipient, "POST", {
    code: firstCode, handoffConfirmed: true
  }), 404);

  const partial = (await expectResponse(await confirm(session, recipient, firstCode), 200)).exchange;
  assert.ok(partial.recipient_confirmed_at);
  assert.equal(partial.proposer_confirmed_at, null);
  assert.equal(partial.status, "IN_PROGRESS");
  assert.deepEqual(await listingStates([offered, requested]), [["ACTIVE", session], ["ACTIVE", session]]);
  assert.equal((await expectResponse(await call(`/trade-offers/${id}`, sender), 200)).tradeOffer.status, "ACCEPTED");
  await expectResponse(await confirm(session, recipient, firstCode), 409);
  const secondCode = (await expectResponse(await challenge(session, recipient), 200)).challenge.code;
  const parallel = await Promise.all([confirm(session, sender, secondCode), confirm(session, sender, secondCode)]);
  assert.deepEqual(parallel.map((response) => response.status).sort(), [200, 409]);
  const verified = (await parallel.find((response) => response.ok)!.json()).exchange;
  assert.equal(verified.status, "VERIFIED");
  assert.equal(verified.handoff_available, false);
  assert.ok(verified.proposer_confirmed_at && verified.recipient_confirmed_at);
  assert.deepEqual(await listingStates([offered, requested]), [["TRADED", null], ["TRADED", null]]);
  assert.equal((await expectResponse(await call(`/trade-offers/${id}`, recipient), 200)).tradeOffer.status, "COMPLETED");
  await expectResponse(await call(`/listings/${offered}`, outsider), 404);
  await expectResponse(await call("/purchase-requests", outsider, "POST", { listingId: requested, offeredPrice: 12 }), 409);
  const { rows: events } = await pool.query(
    "SELECT actor_id, event_type, details FROM transaction_events WHERE trade_offer_id = $1", [id]
  );
  assert.deepEqual(events.map(({ event_type }) => event_type).sort(), [
    "TRADE_EXCHANGE_VERIFIED", "TRADE_HANDOFF_CONFIRMED", "TRADE_HANDOFF_CONFIRMED", "TRADE_OFFER_ACCEPTED"
  ]);
  assert.deepEqual(new Set(events.map(({ actor_id }) => actor_id)), new Set([senderId, recipientId]));
  for (const event of events) assert.deepEqual(event.details, { session_id: session });
});

test("an account shares its handoff rate limit across trade and purchase routes", async () => {
  for (let count = 0; count < 29; count++) {
    await expectResponse(await confirm(randomUUID(), fourth, "0123456789AB"), 404);
  }
  const purchasePath = `/purchase-exchanges/${randomUUID()}/confirm`;
  const input = { code: "0123456789AB", handoffConfirmed: true };
  await expectResponse(await call(purchasePath, fourth, "POST", input), 404);
  const limited = await call(purchasePath, fourth, "POST", input);
  await expectResponse(limited, 429);
  assert.ok(Number(limited.headers.get("Retry-After")) > 0);
  await expectResponse(await confirm(randomUUID(), fourth, input.code), 429);
});
