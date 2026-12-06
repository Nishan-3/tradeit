import { pool } from "../config/db.js";
import type { CreatePurchaseRequestInput } from "../schemas/purchaserequestSchema.js";

import { rejectCompetingTradeOffers } from "./tradeOfferService.js";

export class PurchaseRequestError extends Error {
  constructor(public readonly status: 403 | 404 | 409, message: string) {
    super(message);
  }
}

export async function createPurchase(
  buyerId: string,
  data: CreatePurchaseRequestInput
) {
  const client = await pool.connect();

  try {
    await client.query("BEGIN ISOLATION LEVEL READ COMMITTED");

    // FOR UPDATE conflicts with both listing updates and the reservation FK's key-share lock.
    const { rows: [listing] } = await client.query<{
      owner_id: string;
      listing_type: string;
      status: string;
    }>(
      `SELECT owner_id, listing_type, status
       FROM listings
       WHERE id = $1
       FOR UPDATE`,
      [data.listingId]
    );

    if (!listing) {
      throw new PurchaseRequestError(404, "Listing not found");
    }
    if (buyerId === listing.owner_id) {
      throw new PurchaseRequestError(403, "You cannot purchase your own listing");
    }
    if (listing.status !== "ACTIVE") {
      throw new PurchaseRequestError(409, "Listing is not available");
    }
    if (listing.listing_type !== "SELL" && listing.listing_type !== "BOTH") {
      throw new PurchaseRequestError(409, "This listing is only available for trade");
    }

    // A separate statement sees reservations committed while the listing lock was pending.
    const reservation = await client.query(
      "SELECT 1 FROM listing_reservations WHERE listing_id = $1",
      [data.listingId]
    );
    if (reservation.rowCount) {
      throw new PurchaseRequestError(409, "Listing is reserved");
    }

    const { rows: [purchaseRequest] } = await client.query(
      `INSERT INTO purchase_requests (buyer_id, listing_id, offered_price, status)
       VALUES ($1, $2, $3, 'PENDING')
       ON CONFLICT (buyer_id, listing_id) WHERE status = 'PENDING' DO NOTHING
       RETURNING id, buyer_id, listing_id, offered_price, status, created_at, updated_at`,
      [buyerId, data.listingId, String(data.offeredPrice)]
    );
    if (!purchaseRequest) {
      throw new PurchaseRequestError(409, "You already have a pending request for this listing");
    }

    await client.query("COMMIT");
    return purchaseRequest;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function getIncomingPurchases(sellerId: string) {
  const { rows } = await pool.query(
    `SELECT pr.id, pr.listing_id, l.title AS listing_title,
            COALESCE(p.display_name, 'Unknown buyer') AS buyer_display_name,
            pr.offered_price, pr.status, pr.created_at, pr.updated_at
     FROM purchase_requests pr
     JOIN listings l ON l.id = pr.listing_id
     LEFT JOIN profiles p ON p.user_id = pr.buyer_id
     WHERE l.owner_id = $1
     ORDER BY pr.created_at DESC, pr.id DESC`,
    [sellerId]
  );
  return rows;
}

export async function decidePurchase(sellerId: string, requestId: string, decision: "accept" | "reject") {
  const client = await pool.connect();
  try {
    await client.query("BEGIN ISOLATION LEVEL READ COMMITTED");

    // Serialize decisions and new offers on the listing before taking any request locks.
    const { rows: [listing] } = await client.query(
      `SELECT l.id, l.owner_id, l.listing_type, l.status
       FROM listings l
       JOIN purchase_requests pr ON pr.listing_id = l.id
       WHERE pr.id = $1
       FOR UPDATE OF l`,
      [requestId]
    );
    if (!listing) {
      throw new PurchaseRequestError(404, "Purchase request not found");
    }
    if (listing.owner_id !== sellerId) {
      throw new PurchaseRequestError(403, "Only the listing owner can manage this offer");
    }

    const { rows: [request] } = await client.query(
      "SELECT status FROM purchase_requests WHERE id = $1 AND listing_id = $2 FOR UPDATE",
      [requestId, listing.id]
    );
    if (!request) {
      throw new PurchaseRequestError(404, "Purchase request not found");
    }
    if (request.status !== "PENDING") {
      throw new PurchaseRequestError(409, "This offer is no longer pending");
    }

    let exchangeSessionId: string | undefined;
    if (decision === "accept") {
      if (listing.status !== "ACTIVE" || !["SELL", "BOTH"].includes(listing.listing_type)) {
        throw new PurchaseRequestError(409, "Listing is not available for purchase");
      }
      const reservation = await client.query(
        "SELECT 1 FROM listing_reservations WHERE listing_id = $1",
        [listing.id]
      );
      if (reservation.rowCount) {
        throw new PurchaseRequestError(409, "Listing is reserved");
      }

      const { rows: [session] } = await client.query(
        `INSERT INTO exchange_sessions (purchase_request_id, status)
         VALUES ($1, 'IN_PROGRESS') RETURNING id`,
        [requestId]
      );
      exchangeSessionId = session.id;
      await client.query(
        "INSERT INTO listing_reservations (listing_id, session_id) VALUES ($1, $2)",
        [listing.id, exchangeSessionId]
      );
    }

    const { rows: [purchaseRequest] } = await client.query(
      `UPDATE purchase_requests SET status = $2, updated_at = now()
       WHERE id = $1
       RETURNING id, listing_id, offered_price, status, created_at, updated_at`,
      [requestId, decision === "accept" ? "ACCEPTED" : "REJECTED"]
    );

    if (decision === "accept") {
      await client.query(
        `UPDATE purchase_requests SET status = 'REJECTED', updated_at = now()
         WHERE listing_id = $1 AND id <> $2 AND status = 'PENDING'`,
        [listing.id, requestId]
      );
    }

    if (decision === "accept") await rejectCompetingTradeOffers(client, [listing.id]);

    await client.query("COMMIT");
    return { purchaseRequest, exchangeSessionId };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
