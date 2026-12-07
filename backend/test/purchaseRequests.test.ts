import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { after, before, beforeEach, test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import express from "express";
import { pool } from "../src/config/db.js";
import purchaseRequestRoutes from "../src/routes/purchaserequestRoutes.js";
import { createSession } from "../src/services/sessionService.js";

let buyerId: string;
const ownerId = randomUUID();
const otherBuyerId = randomUUID();
const listingIds: string[] = [];
const testUsers = [ownerId, otherBuyerId];
let cookie: string;
let sellerCookie: string;
let otherBuyerCookie: string;
let endpoint: string;
let server: ReturnType<ReturnType<typeof express>["listen"]> | undefined;

before(async () => {
  await pool.query(
    "INSERT INTO users (id, email, password_hash) VALUES ($1, $2, 'test'), ($3, $4, 'test')",
    [ownerId, `${ownerId}@example.test`, otherBuyerId, `${otherBuyerId}@example.test`]
  );
  [sellerCookie, otherBuyerCookie] = await Promise.all(
    [ownerId, otherBuyerId].map(async (id) => `tradeit_session=${(await createSession(id)).token}`)
  );

  const app = express();
  app.use(express.json());
  app.use("/api/purchase-requests", purchaseRequestRoutes);
  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  endpoint = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/purchase-requests`;
});

beforeEach(async () => {
  // Use a fresh buyer so validation and concurrency cases don't share an abuse quota.
  buyerId = randomUUID();
  testUsers.push(buyerId);
  await pool.query("INSERT INTO users (id, email, password_hash) VALUES ($1, $2, 'test')", [buyerId, `${buyerId}@example.test`]);
  await pool.query("INSERT INTO profiles (user_id, display_name) VALUES ($1, 'Test Buyer')", [buyerId]);
  cookie = `tradeit_session=${(await createSession(buyerId)).token}`;
});

after(async () => {
  try {
    if (server) {
      await new Promise<void>((resolve, reject) =>
        server!.close((error) => error ? reject(error) : resolve())
      );
    }
    await pool.query("DELETE FROM listing_reservations WHERE listing_id = ANY($1::uuid[])", [listingIds]);
    await pool.query(
      `DELETE FROM exchange_sessions WHERE purchase_request_id IN (
         SELECT id FROM purchase_requests WHERE listing_id = ANY($1::uuid[])
       )`,
      [listingIds]
    );
    await pool.query("DELETE FROM purchase_requests WHERE listing_id = ANY($1::uuid[])", [listingIds]);
    await pool.query("DELETE FROM listings WHERE id = ANY($1::uuid[])", [listingIds]);
    await pool.query("DELETE FROM users WHERE id = ANY($1::uuid[])", [testUsers]);
  } finally {
    await pool.end();
  }
});

async function listing(options: {
  type?: "SELL" | "TRADE" | "BOTH";
  owner?: string;
  status?: "ACTIVE" | "RESERVED" | "REMOVED";
} = {}) {
  const id = randomUUID();
  const { type = "SELL", owner = ownerId, status = "ACTIVE" } = options;
  await pool.query(
    "INSERT INTO listings (id, owner_id, title, listing_type, status, price) VALUES ($1, $2, 'Test listing', $3, $4, $5)",
    [id, owner, type, status, type === "TRADE" ? null : 25]
  );
  listingIds.push(id);
  return id;
}

function post(body: object, sessionCookie = cookie) {
  return fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json", Cookie: sessionCookie },
    body: JSON.stringify(body)
  });
}

async function expectStatus(response: Response, status: number) {
  const body = await response.json();
  assert.equal(response.status, status, JSON.stringify(body));
  return body;
}

test("creates PENDING requests for SELL and BOTH using the session buyer and exact prices", async () => {
  for (const [type, offer, storedPrice] of [
    ["SELL", 0, "0.00"],
    ["BOTH", 9_999_999_999.99, "9999999999.99"]
  ] as const) {
    const listingId = await listing({ type });
    const body = await expectStatus(await post({ listingId, offeredPrice: offer, buyerId: ownerId, status: "ACCEPTED" }), 201);
    assert.equal(body.success, true);
    const { rows: [stored] } = await pool.query("SELECT * FROM purchase_requests WHERE id = $1", [body.purchaseRequest.id]);
    assert.equal(stored.buyer_id, buyerId);
    assert.equal(stored.listing_id, listingId);
    assert.equal(stored.offered_price, storedPrice);
    assert.equal(stored.status, "PENDING");
  }
});

test("rejects invalid UUIDs and prices", async () => {
  const listingId = await listing();
  await expectStatus(await post({ listingId: "invalid", offeredPrice: 1 }), 400);
  for (const offeredPrice of [-1, 1.001, 9_999_999_999.999, 10_000_000_000, 1e-7, "1.00", null, undefined]) {
    await expectStatus(await post({ listingId, offeredPrice }), 400);
  }
});

test("requires a valid session even when buyerId is supplied", async () => {
  const body = { listingId: await listing(), offeredPrice: 10, buyerId };
  await expectStatus(await post(body, ""), 401);
  await expectStatus(await post(body, "tradeit_session=invalid"), 401);
});

test("rejects missing, self-owned, trade-only and unavailable listings", async () => {
  await expectStatus(await post({ listingId: randomUUID(), offeredPrice: 10 }), 404);
  for (const [options, status] of [
    [{ owner: buyerId }, 403],
    [{ type: "TRADE" }, 409],
    [{ status: "RESERVED" }, 409],
    [{ status: "REMOVED" }, 409]
  ] as const) {
    await expectStatus(await post({ listingId: await listing(options), offeredPrice: 10 }), status);
  }
});

test("rejects a duplicate PENDING request and allows a new request after cancellation", async () => {
  const body = { listingId: await listing(), offeredPrice: 10.29 };
  const first = await expectStatus(await post(body), 201);
  await expectStatus(await post(body), 409);
  await pool.query("UPDATE purchase_requests SET status = 'CANCELLED' WHERE id = $1", [first.purchaseRequest.id]);
  await expectStatus(await post(body), 201);
});

test("concurrent requests from the same buyer create exactly one pending row", async () => {
  const listingId = await listing();
  const responses = await Promise.all(Array.from({ length: 6 }, () => post({ listingId, offeredPrice: 10 })));
  assert.deepEqual(responses.map((response) => response.status).sort(), [201, 409, 409, 409, 409, 409]);
  await Promise.all(responses.map((response) => response.json()));
  const { rowCount } = await pool.query(
    "SELECT id FROM purchase_requests WHERE listing_id = $1 AND buyer_id = $2 AND status = 'PENDING'",
    [listingId, buyerId]
  );
  assert.equal(rowCount, 1);
});

test("waits for a concurrent reservation and rejects it even if listing status stays ACTIVE", async () => {
  const listingId = await listing();
  const otherListingId = await listing();
  const request = await expectStatus(await post({ listingId: otherListingId, offeredPrice: 10 }), 201);
  const { rows: [session] } = await pool.query(
    "INSERT INTO exchange_sessions (purchase_request_id) VALUES ($1) RETURNING id",
    [request.purchaseRequest.id]
  );

  const client = await pool.connect();
  let response: Promise<Response> | undefined;
  try {
    await client.query("BEGIN");
    const { rows: [backend] } = await client.query("SELECT pg_backend_pid() AS pid");
    await client.query("INSERT INTO listing_reservations (listing_id, session_id) VALUES ($1, $2)", [listingId, session.id]);
    response = post({ listingId, offeredPrice: 10 });

    let blocked = false;
    for (let attempt = 0; attempt < 100 && !blocked; attempt++) {
      const result = await client.query(
        `SELECT 1 FROM pg_stat_activity
         WHERE $1 = ANY(pg_blocking_pids(pid))`,
        [backend.pid]
      );
      blocked = result.rowCount === 1;
      if (!blocked) await delay(20);
    }
    assert.ok(blocked, "Purchase request should wait for the reservation transaction");
    await client.query("COMMIT");
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }

  await expectStatus(await response, 409);
  await expectStatus(await post({ listingId, offeredPrice: 10 }), 409);
  const { rowCount } = await pool.query("SELECT id FROM purchase_requests WHERE listing_id = $1", [listingId]);
  assert.equal(rowCount, 0);
});

function incoming(sessionCookie = sellerCookie) {
  return fetch(`${endpoint}/incoming`, { headers: { Cookie: sessionCookie } });
}

function decide(id: string, decision: "accept" | "reject", sessionCookie = sellerCookie) {
  return fetch(`${endpoint}/${id}/${decision}`, {
    method: "PATCH",
    headers: { Cookie: sessionCookie }
  });
}

async function offer(listingId: string, sessionCookie = cookie) {
  const { purchaseRequest } = await expectStatus(await post({ listingId, offeredPrice: 19.95 }, sessionCookie), 201);
  return purchaseRequest.id as string;
}

async function exchangesFor(listingId: string) {
  const { rows } = await pool.query(
    `SELECT es.id, es.purchase_request_id, es.status, lr.listing_id
     FROM exchange_sessions es
     JOIN purchase_requests pr ON pr.id = es.purchase_request_id
     LEFT JOIN listing_reservations lr ON lr.session_id = es.id
     WHERE pr.listing_id = $1`,
    [listingId]
  );
  return rows;
}

test("lists only the seller's incoming offers newest first with buyer display names and no private fields", async () => {
  const listingId = await listing();
  const oldest = await offer(listingId);
  const newest = await offer(listingId, otherBuyerCookie);
  const unrelated = await offer(await listing({ owner: otherBuyerId }));
  await pool.query("UPDATE purchase_requests SET created_at = now() - interval '1 day' WHERE id = $1", [oldest]);

  await expectStatus(await incoming(""), 401);
  const buyerView = await expectStatus(await incoming(cookie), 200);
  assert.deepEqual(buyerView.purchaseRequests, []);
  const { purchaseRequests } = await expectStatus(await incoming(), 200);
  assert.equal(purchaseRequests.some((item: { id: string }) => item.id === unrelated), false);
  const listingOffers = purchaseRequests.filter((item: { listing_id: string }) => item.listing_id === listingId);
  assert.deepEqual(listingOffers.map((item: { id: string }) => item.id), [newest, oldest]);
  assert.deepEqual(Object.keys(listingOffers[1]).sort(), [
    "buyer_display_name", "created_at", "id", "listing_id", "listing_title", "offered_price", "status", "updated_at"
  ]);
  assert.equal(listingOffers[1].buyer_display_name, "Test Buyer");
  assert.equal(listingOffers[1].listing_title, "Test listing");
  assert.equal(listingOffers[1].offered_price, "19.95");
  assert.equal(listingOffers[1].status, "PENDING");
});

test("requires authentication, a valid ID, and listing ownership for both decisions", async () => {
  const listingId = await listing();
  const id = await offer(listingId);
  for (const decision of ["accept", "reject"] as const) {
    await expectStatus(await decide(id, decision, ""), 401);
    await expectStatus(await decide("invalid", decision), 400);
    await expectStatus(await decide(randomUUID(), decision), 404);
    await expectStatus(await decide(id, decision, cookie), 403);
    await expectStatus(await decide(id, decision, otherBuyerCookie), 403);
  }
  assert.deepEqual(await exchangesFor(listingId), []);
  const { rows: [request] } = await pool.query("SELECT status FROM purchase_requests WHERE id = $1", [id]);
  assert.equal(request.status, "PENDING");
});

test("accepts an offer, reserves its listing, and rejects competing pending offers", async () => {
  const listingId = await listing({ type: "BOTH" });
  const accepted = await offer(listingId);
  const competing = await offer(listingId, otherBuyerCookie);
  const unrelated = await offer(await listing());
  const { purchaseRequest, exchangeSessionId } = await expectStatus(await decide(accepted, "accept"), 200);

  assert.equal(purchaseRequest.id, accepted);
  assert.equal(purchaseRequest.status, "ACCEPTED");
  assert.deepEqual(await exchangesFor(listingId), [{
    id: exchangeSessionId, purchase_request_id: accepted, status: "IN_PROGRESS", listing_id: listingId
  }]);
  const { purchaseRequests } = await expectStatus(await incoming(), 200);
  for (const [id, status] of [[accepted, "ACCEPTED"], [competing, "REJECTED"], [unrelated, "PENDING"]]) {
    assert.equal(purchaseRequests.find((item: { id: string }) => item.id === id).status, status);
  }
  const { rows: [storedListing] } = await pool.query("SELECT status FROM listings WHERE id = $1", [listingId]);
  assert.equal(storedListing.status, "ACTIVE");
  await expectStatus(await decide(accepted, "accept"), 409);
  await expectStatus(await decide(accepted, "reject"), 409);
  await expectStatus(await post({ listingId, offeredPrice: 20 }), 409);
  assert.equal((await exchangesFor(listingId)).length, 1);
});

test("rejects an offer without creating an exchange or affecting a competing offer", async () => {
  const listingId = await listing();
  const id = await offer(listingId);
  const competing = await offer(listingId, otherBuyerCookie);
  const body = await expectStatus(await decide(id, "reject"), 200);
  assert.equal(body.purchaseRequest.status, "REJECTED");
  assert.equal(body.exchangeSessionId, undefined);
  await expectStatus(await decide(id, "reject"), 409);
  await expectStatus(await decide(id, "accept"), 409);
  assert.deepEqual(await exchangesFor(listingId), []);
  const { rowCount } = await pool.query("SELECT 1 FROM listing_reservations WHERE listing_id = $1", [listingId]);
  assert.equal(rowCount, 0);
  const { rows: [request] } = await pool.query("SELECT status FROM purchase_requests WHERE id = $1", [competing]);
  assert.equal(request.status, "PENDING");
  await offer(listingId);
});

test("cannot accept on an inactive, trade-only, or already reserved listing", async () => {
  const inactive = await listing();
  const inactiveOffer = await offer(inactive);
  await pool.query("UPDATE listings SET status = 'REMOVED' WHERE id = $1", [inactive]);
  await expectStatus(await decide(inactiveOffer, "accept"), 409);

  const tradeOnly = await listing();
  const tradeOffer = await offer(tradeOnly);
  await pool.query("UPDATE listings SET listing_type = 'TRADE', price = NULL WHERE id = $1", [tradeOnly]);
  await expectStatus(await decide(tradeOffer, "accept"), 409);

  const reserved = await listing();
  const reservedOffer = await offer(reserved);
  const otherOffer = await offer(await listing());
  const { rows: [exchange] } = await pool.query(
    "INSERT INTO exchange_sessions (purchase_request_id, status) VALUES ($1, 'IN_PROGRESS') RETURNING id",
    [otherOffer]
  );
  await pool.query("INSERT INTO listing_reservations (listing_id, session_id) VALUES ($1, $2)", [reserved, exchange.id]);
  await expectStatus(await decide(reservedOffer, "accept"), 409);
  assert.deepEqual(await exchangesFor(reserved), []);
});

test("concurrent acceptances create exactly one exchange and reservation", async () => {
  const listingId = await listing();
  const first = await offer(listingId);
  const second = await offer(listingId, otherBuyerCookie);
  const responses = await Promise.all([decide(first, "accept"), decide(second, "accept")]);
  assert.deepEqual(responses.map((response) => response.status).sort(), [200, 409]);
  const [firstBody, secondBody] = await Promise.all(responses.map((response) => response.json()));
  const winner = responses[0]!.ok ? firstBody : secondBody;
  const { rows } = await pool.query("SELECT status FROM purchase_requests WHERE listing_id = $1 ORDER BY status", [listingId]);
  assert.deepEqual(rows.map((row) => row.status), ["ACCEPTED", "REJECTED"]);
  assert.deepEqual(await exchangesFor(listingId), [{
    id: winner.exchangeSessionId, purchase_request_id: winner.purchaseRequest.id, status: "IN_PROGRESS", listing_id: listingId
  }]);
});
