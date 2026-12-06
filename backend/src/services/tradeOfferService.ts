import type { PoolClient } from "pg";
import { pool } from "../config/db.js";
import type { CreateTradeOfferInput, TradeOfferDecision } from "../schemas/tradeOfferSchema.js";
import { lockListings } from "./listingLocks.js";

// Each item represents what its owner would give. Limit this workflow to exactly one item per side.
export const directTradeItems = `
  JOIN trade_offer_items offered ON offered.offer_id = trade.id AND offered.offered_by_user_id = trade.sender_id
  JOIN trade_offer_items requested ON requested.offer_id = trade.id AND requested.offered_by_user_id = trade.receiver_id
  AND NOT EXISTS (
    SELECT 1 FROM trade_offer_items extra
    WHERE extra.offer_id = trade.id AND extra.id NOT IN (offered.id, requested.id)
  )`;

const directTradeDetails = `
  SELECT trade.id, trade.status, trade.created_at, trade.updated_at,
         COALESCE(sender.display_name, 'Trade member') AS sender_name,
         COALESCE(receiver.display_name, 'Trade member') AS recipient_name,
         jsonb_build_object('id', give.id, 'title', give.title, 'images', give_images.urls) AS offered_item,
         jsonb_build_object('id', receive.id, 'title', receive.title, 'images', receive_images.urls) AS requested_item
  FROM trade_offers trade
  ${directTradeItems}
  JOIN listings give ON give.id = offered.listing_id
  JOIN listings receive ON receive.id = requested.listing_id
  LEFT JOIN profiles sender ON sender.user_id = trade.sender_id
  LEFT JOIN profiles receiver ON receiver.user_id = trade.receiver_id
  CROSS JOIN LATERAL (
    SELECT COALESCE(jsonb_agg(image_url ORDER BY position, id), '[]'::jsonb) AS urls
    FROM listing_images WHERE listing_id = give.id
  ) give_images
  CROSS JOIN LATERAL (
    SELECT COALESCE(jsonb_agg(image_url ORDER BY position, id), '[]'::jsonb) AS urls
    FROM listing_images WHERE listing_id = receive.id
  ) receive_images`;

export class TradeOfferError extends Error {
  constructor(public readonly status: 403 | 404 | 409, message: string) {
    super(message);
  }
}

async function tradeTransaction<T>(action: (client: PoolClient) => Promise<T>) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN ISOLATION LEVEL READ COMMITTED");
    const result = await action(client);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function checkTradable(client: PoolClient, listings: Awaited<ReturnType<typeof lockListings>>["rows"]) {
  if (listings.some((listing) => listing.status !== "ACTIVE" || !["TRADE", "BOTH"].includes(listing.listing_type))) {
    throw new TradeOfferError(409, "Both items must be active and available for trade.");
  }
  const reservation = await client.query(
    "SELECT 1 FROM listing_reservations WHERE listing_id = ANY($1::uuid[])",
    [listings.map((listing) => listing.id)]
  );
  if (reservation.rowCount) throw new TradeOfferError(409, "One of these items is already reserved.");
}

export async function getTradeOffers(userId: string, direction: "incoming" | "outgoing") {
  const participant = direction === "incoming" ? "receiver_id" : "sender_id";
  const { rows } = await pool.query(
    `${directTradeDetails} WHERE trade.${participant} = $1 ORDER BY trade.created_at DESC, trade.id DESC`,
    [userId]
  );
  return rows;
}

export async function getTradeOffer(userId: string, id: string) {
  const { rows: [trade] } = await pool.query(
    `${directTradeDetails} WHERE trade.id = $1 AND $2 IN (trade.sender_id, trade.receiver_id)`,
    [id, userId]
  );
  if (!trade) throw new TradeOfferError(404, "Trade offer not found.");
  return trade;
}

export async function createTradeOffer(userId: string, input: CreateTradeOfferInput) {
  return tradeTransaction(async (client) => {
    const { rows: listings } = await lockListings(client, [input.offeredListingId, input.requestedListingId]);
    const offered = listings.find((item) => item.id === input.offeredListingId);
    const requested = listings.find((item) => item.id === input.requestedListingId);
    if (!offered || !requested) throw new TradeOfferError(404, "One of these listings could not be found.");
    if (offered.owner_id !== userId) throw new TradeOfferError(403, "You can only offer an item you own.");
    if (requested.owner_id === userId) throw new TradeOfferError(403, "You can’t trade with yourself.");
    await checkTradable(client, listings);

    const duplicate = await client.query(
      `SELECT 1 FROM trade_offers trade ${directTradeItems}
       WHERE trade.status = 'PENDING'
       AND ((offered.listing_id = $1 AND requested.listing_id = $2)
         OR (offered.listing_id = $2 AND requested.listing_id = $1))`,
      [offered.id, requested.id]
    );
    if (duplicate.rowCount) throw new TradeOfferError(409, "A pending trade already exists for these items.");

    const { rows: [trade] } = await client.query(
      "INSERT INTO trade_offers (sender_id, receiver_id) VALUES ($1, $2) RETURNING id",
      [userId, requested.owner_id]
    );
    await client.query(
      `INSERT INTO trade_offer_items (offer_id, listing_id, offered_by_user_id)
       VALUES ($1, $2, $3), ($1, $4, $5)`,
      [trade.id, offered.id, userId, requested.id, requested.owner_id]
    );
    const { rows: [details] } = await client.query(`${directTradeDetails} WHERE trade.id = $1`, [trade.id]);
    return details;
  });
}

async function lockPendingTradeOffers(client: PoolClient, listingIds: string[]) {
  const { rows } = await client.query<{ id: string }>(
    `SELECT trade.id FROM trade_offers trade WHERE trade.status = 'PENDING'
     AND EXISTS (SELECT 1 FROM trade_offer_items item WHERE item.offer_id = trade.id
                 AND item.listing_id = ANY($1::uuid[]))
     ORDER BY trade.id FOR UPDATE`,
    [listingIds]
  );
  return rows.map(({ id }) => id);
}

async function rejectTradeOffers(client: PoolClient, ids: string[]) {
  await client.query("UPDATE trade_offers SET status = 'REJECTED' WHERE id = ANY($1::uuid[])", [ids]);
}

export async function rejectCompetingTradeOffers(client: PoolClient, listingIds: string[]) {
  await rejectTradeOffers(client, await lockPendingTradeOffers(client, listingIds));
}

const tradePair = `
  SELECT trade.id, trade.sender_id, trade.receiver_id, trade.status,
         offered.listing_id AS offered_id, requested.listing_id AS requested_id
  FROM trade_offers trade ${directTradeItems} WHERE trade.id = $1`;

export async function decideTradeOffer(userId: string, id: string, decision: TradeOfferDecision) {
  return tradeTransaction(async (client) => {
    const { rows: [initial] } = await client.query(tradePair, [id]);
    if (!initial) throw new TradeOfferError(404, "Trade offer not found.");
    const expectedActor = decision === "withdraw" ? initial.sender_id : initial.receiver_id;
    if (expectedActor !== userId) throw new TradeOfferError(403, "You can’t take this action on the trade offer.");

    const listingIds = [initial.offered_id, initial.requested_id];
    const { rows: listings } = await lockListings(client, listingIds);
    // Disjoint listing pairs can share competing offers. Lock all affected offers in ID order.
    const pendingIds = decision === "accept" ? await lockPendingTradeOffers(client, listingIds) : [];
    const { rows: [trade] } = await client.query(`${tradePair} FOR UPDATE OF trade`, [id]);
    if (!trade) throw new TradeOfferError(404, "Trade offer not found.");
    if ((decision === "withdraw" ? trade.sender_id : trade.receiver_id) !== userId) {
      throw new TradeOfferError(403, "You can’t take this action on the trade offer.");
    }
    if (trade.status !== "PENDING") throw new TradeOfferError(409, "This trade offer is no longer pending.");
    if (trade.offered_id !== initial.offered_id || trade.requested_id !== initial.requested_id) {
      throw new TradeOfferError(409, "The items in this offer changed. Refresh and try again.");
    }

    let exchangeSessionId: string | undefined;
    if (decision === "accept") {
      const offered = listings.find((item) => item.id === trade.offered_id);
      const requested = listings.find((item) => item.id === trade.requested_id);
      if (!offered || !requested || offered.owner_id !== trade.sender_id || requested.owner_id !== trade.receiver_id) {
        throw new TradeOfferError(409, "The items are no longer owned by the original participants.");
      }
      await checkTradable(client, listings);

      const { rows: [session] } = await client.query(
        "INSERT INTO exchange_sessions (trade_offer_id, status) VALUES ($1, 'IN_PROGRESS') RETURNING id",
        [trade.id]
      );
      exchangeSessionId = session.id;
      await client.query(
        `INSERT INTO listing_reservations (listing_id, session_id)
         SELECT id, $2 FROM unnest($1::uuid[]) AS item(id) ORDER BY id`,
        [listingIds, session.id]
      );
      await client.query(
        "UPDATE purchase_requests SET status = 'REJECTED' WHERE listing_id = ANY($1::uuid[]) AND status = 'PENDING'",
        [listingIds]
      );
      await rejectTradeOffers(client, pendingIds.filter((offerId) => offerId !== trade.id));
      await client.query(
        `INSERT INTO transaction_events (actor_id, trade_offer_id, event_type, details)
         VALUES ($1, $2, 'TRADE_OFFER_ACCEPTED', jsonb_build_object('session_id', $3::uuid))`,
        [userId, trade.id, session.id]
      );
    }

    const status = decision === "accept" ? "ACCEPTED" : decision === "reject" ? "REJECTED" : "CANCELLED";
    await client.query("UPDATE trade_offers SET status = $2 WHERE id = $1", [id, status]);
    const { rows: [tradeOffer] } = await client.query(`${directTradeDetails} WHERE trade.id = $1`, [id]);
    return { tradeOffer, exchangeSessionId };
  });
}
