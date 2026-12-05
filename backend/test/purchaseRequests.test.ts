import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { after, before, test } from "node:test";
import { setTimeout as delay } from "node:timers/promises";
import express from "express";
import { pool } from "../src/config/db.js";
import purchaseRequestRoutes from "../src/routes/purchaserequestRoutes.js";
import { createSession } from "../src/services/sessionService.js";

const buyerId = randomUUID();
const ownerId = randomUUID();
const listingIds: string[] = [];
let cookie: string;
let endpoint: string;
let server: ReturnType<ReturnType<typeof express>["listen"]> | undefined;

before(async () => {
  await pool.query(
    "INSERT INTO users (id, email, password_hash) VALUES ($1, $2, 'test'), ($3, $4, 'test')",
    [buyerId, `${buyerId}@example.test`, ownerId, `${ownerId}@example.test`]
  );
  const session = await createSession(buyerId);
  cookie = `tradeit_session=${session.token}`;

  const app = express();
  app.use(express.json());
  app.use("/api/purchase-requests", purchaseRequestRoutes);
  server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  endpoint = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/purchase-requests`;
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
    await pool.query("DELETE FROM users WHERE id = ANY($1::uuid[])", [[buyerId, ownerId]]);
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
