import { pool } from "../config/db.js";
import type { CreatePurchaseRequestInput } from "../schemas/purchaserequestSchema.js";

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
