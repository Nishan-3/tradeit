import { createHash, randomBytes } from "node:crypto";
import type { PoolClient } from "pg";
import { pool } from "../config/db.js";
import { handoffCodeAlphabet } from "../schemas/purchaseExchangeSchema.js";
import { lockListings } from "./listingLocks.js";
import { directTradeItems } from "./tradeOfferService.js";

export type ExchangeKind = "purchase" | "trade";

const challengeLifetimeSeconds = 120;

export class PurchaseExchangeError extends Error {
  constructor(public readonly status: 400 | 404 | 409 | 410, message: string) {
    super(message);
  }
}

interface ExchangeSource {
  source_id: string;
  participant_id: string;
  peer_id: string;
  listing_ids: string[];
  status: string;
  source_status: string;
  expired: boolean;
}

const purchaseProgress = `
  SELECT es.id, es.status, es.created_at, l.title AS listing_title, pr.offered_price,
         (SELECT image_url FROM listing_images
          WHERE listing_id = l.id ORDER BY position, id LIMIT 1) AS listing_image_url,
         CASE WHEN pr.buyer_id = $1 THEN 'buyer' ELSE 'seller' END AS role,
         buyer.confirmed_at AS buyer_confirmed_at,
         seller.confirmed_at AS seller_confirmed_at,
         (es.status = 'IN_PROGRESS' AND pr.status = 'ACCEPTED'
          AND l.status IN ('ACTIVE', 'RESERVED')
          AND pr.buyer_id <> l.owner_id
          AND (es.expires_at IS NULL OR es.expires_at > clock_timestamp())
          AND lr.listing_id IS NOT NULL) AS handoff_available
  FROM exchange_sessions es
  JOIN purchase_requests pr ON pr.id = es.purchase_request_id
  JOIN listings l ON l.id = pr.listing_id
  LEFT JOIN listing_reservations lr ON lr.listing_id = l.id AND lr.session_id = es.id
  LEFT JOIN exchange_confirmations buyer ON buyer.session_id = es.id
    AND buyer.user_id = pr.buyer_id AND buyer.status = 'CONFIRMED'
  LEFT JOIN exchange_confirmations seller ON seller.session_id = es.id
    AND seller.user_id = l.owner_id AND seller.status = 'CONFIRMED'
  WHERE (pr.buyer_id = $1 OR l.owner_id = $1)`;

const tradeProgress = `
  SELECT es.id, es.status, es.created_at,
         CASE WHEN trade.sender_id = $1 THEN 'proposer' ELSE 'recipient' END AS role,
         proposer.confirmed_at AS proposer_confirmed_at,
         recipient.confirmed_at AS recipient_confirmed_at,
         jsonb_build_object('id', give.id, 'title', give.title, 'image_url',
           (SELECT image_url FROM listing_images WHERE listing_id = give.id ORDER BY position, id LIMIT 1)) AS offered_item,
         jsonb_build_object('id', receive.id, 'title', receive.title, 'image_url',
           (SELECT image_url FROM listing_images WHERE listing_id = receive.id ORDER BY position, id LIMIT 1)) AS requested_item,
         (es.status = 'IN_PROGRESS' AND trade.status = 'ACCEPTED'
          AND give.status IN ('ACTIVE', 'RESERVED') AND receive.status IN ('ACTIVE', 'RESERVED')
          AND give.owner_id = trade.sender_id AND receive.owner_id = trade.receiver_id
          AND (es.expires_at IS NULL OR es.expires_at > clock_timestamp())
          AND give_reservation.listing_id IS NOT NULL AND receive_reservation.listing_id IS NOT NULL) AS handoff_available
  FROM exchange_sessions es
  JOIN trade_offers trade ON es.trade_offer_id = trade.id
  ${directTradeItems}
  JOIN listings give ON give.id = offered.listing_id
  JOIN listings receive ON receive.id = requested.listing_id
  LEFT JOIN listing_reservations give_reservation ON give_reservation.listing_id = give.id AND give_reservation.session_id = es.id
  LEFT JOIN listing_reservations receive_reservation ON receive_reservation.listing_id = receive.id AND receive_reservation.session_id = es.id
  LEFT JOIN exchange_confirmations proposer ON proposer.session_id = es.id
    AND proposer.user_id = trade.sender_id AND proposer.status = 'CONFIRMED'
  LEFT JOIN exchange_confirmations recipient ON recipient.session_id = es.id
    AND recipient.user_id = trade.receiver_id AND recipient.status = 'CONFIRMED'
  WHERE $1 IN (trade.sender_id, trade.receiver_id)`;

const exchangeTypes = {
  purchase: {
    progress: purchaseProgress,
    sourceTable: "purchase_requests",
    sourceAlias: "pr",
    sourceColumn: "purchase_request_id",
    soldStatus: "SOLD",
    eventPrefix: "PURCHASE",
    lookup: `
      SELECT pr.id AS source_id, pr.buyer_id AS participant_id, l.owner_id AS peer_id,
             ARRAY[l.id] AS listing_ids, es.status, pr.status AS source_status,
             COALESCE(es.expires_at <= clock_timestamp(), false) AS expired
      FROM exchange_sessions es JOIN purchase_requests pr ON es.purchase_request_id = pr.id
      JOIN listings l ON l.id = pr.listing_id
      WHERE es.id = $1 AND $2 IN (pr.buyer_id, l.owner_id)`
  },
  trade: {
    progress: tradeProgress,
    sourceTable: "trade_offers",
    sourceAlias: "trade",
    sourceColumn: "trade_offer_id",
    soldStatus: "TRADED",
    eventPrefix: "TRADE",
    lookup: `
      SELECT trade.id AS source_id, trade.sender_id AS participant_id, trade.receiver_id AS peer_id,
             ARRAY[offered.listing_id, requested.listing_id] AS listing_ids,
             es.status, trade.status AS source_status,
             COALESCE(es.expires_at <= clock_timestamp(), false) AS expired
      FROM exchange_sessions es JOIN trade_offers trade ON es.trade_offer_id = trade.id
      ${directTradeItems}
      WHERE es.id = $1 AND $2 IN (trade.sender_id, trade.receiver_id)`
  }
} as const;

export async function getExchanges(kind: ExchangeKind, userId: string) {
  const { rows } = await pool.query(
    `${exchangeTypes[kind].progress} ORDER BY es.created_at DESC, es.id DESC`,
    [userId]
  );
  return rows;
}

function hashChallenge(code: string) {
  return createHash("sha256").update(code).digest("hex");
}

async function withLockedExchange<T>(
  kind: ExchangeKind,
  userId: string,
  sessionId: string,
  action: (client: PoolClient, exchange: ExchangeSource) => Promise<T>
) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN ISOLATION LEVEL READ COMMITTED");

    const { lookup, sourceAlias } = exchangeTypes[kind];
    const params = [sessionId, userId];
    const { rows: [initial] } = await client.query<ExchangeSource>(lookup, params);
    if (!initial) throw new PurchaseExchangeError(404, "Exchange not found.");

    // Match acceptance: lock each listing in ID order before the session and its source.
    const { rows: listings } = await lockListings(client, initial.listing_ids);
    const { rows: [exchange] } = await client.query<ExchangeSource>(
      `${lookup} FOR UPDATE OF es, ${sourceAlias}`, params
    );
    if (!exchange) throw new PurchaseExchangeError(404, "Exchange not found.");
    if (exchange.source_id !== initial.source_id ||
        exchange.listing_ids.some((id, index) => id !== initial.listing_ids[index]) ||
        listings.length !== exchange.listing_ids.length) {
      throw new PurchaseExchangeError(409, "The items in this exchange changed.");
    }
    if (exchange.status === "VERIFIED") {
      throw new PurchaseExchangeError(409, "This handoff is already complete.");
    }
    if (exchange.status === "CANCELLED" || exchange.status === "DISPUTED") {
      throw new PurchaseExchangeError(409, `This exchange is ${exchange.status.toLowerCase()} and cannot be confirmed.`);
    }
    if (exchange.status !== "IN_PROGRESS" || exchange.source_status !== "ACCEPTED" ||
        exchange.participant_id === exchange.peer_id ||
        listings.some((item) => !["ACTIVE", "RESERVED"].includes(item.status))) {
      throw new PurchaseExchangeError(409, "This exchange is unavailable for handoff confirmation.");
    }
    if (exchange.expired) throw new PurchaseExchangeError(410, "This exchange has expired.");

    if (kind === "trade" && exchange.listing_ids.some((id, index) =>
      listings.find((item) => item.id === id)?.owner_id !== (index === 0 ? exchange.participant_id : exchange.peer_id)
    )) {
      throw new PurchaseExchangeError(409, "The items are no longer owned by the trade participants.");
    }

    const reservation = await client.query(
      `SELECT 1 FROM listing_reservations
       WHERE listing_id = ANY($1::uuid[]) AND session_id = $2 ORDER BY listing_id FOR UPDATE`,
      [exchange.listing_ids, sessionId]
    );
    if (reservation.rowCount !== exchange.listing_ids.length) {
      throw new PurchaseExchangeError(409, "This exchange no longer holds the listing reservation.");
    }

    const result = await action(client, exchange);
    await client.query("COMMIT");
    return result;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function rotateChallenge(kind: ExchangeKind, userId: string, sessionId: string) {
  return withLockedExchange(kind, userId, sessionId, async (client, exchange) => {
    const peerId = userId === exchange.participant_id ? exchange.peer_id : exchange.participant_id;
    const peer = await client.query(
      `SELECT 1 FROM exchange_confirmations WHERE session_id = $1 AND user_id = $2 AND status = 'CONFIRMED'`,
      [sessionId, peerId]
    );
    if (peer.rowCount) {
      throw new PurchaseExchangeError(409, "The other participant has already confirmed their handoff.");
    }

    // Each byte maps uniformly to one of 32 readable characters (60 bits total).
    const code = Array.from(randomBytes(12), (byte) => handoffCodeAlphabet.charAt(byte & 31)).join("");
    const { rows: [challenge] } = await client.query(
      `INSERT INTO exchange_confirmations (session_id, user_id, challenge_hash, expires_at)
       VALUES ($1, $2, $3, clock_timestamp() + make_interval(secs => $4))
       ON CONFLICT (session_id, user_id) DO UPDATE
       SET challenge_hash = EXCLUDED.challenge_hash, expires_at = EXCLUDED.expires_at,
           challenge_used_at = NULL
       RETURNING expires_at`,
      [sessionId, userId, hashChallenge(code), challengeLifetimeSeconds]
    );
    return { code, expiresAt: challenge.expires_at };
  });
}

export async function confirmHandoff(kind: ExchangeKind, userId: string, sessionId: string, code: string) {
  return withLockedExchange(kind, userId, sessionId, async (client, exchange) => {
    const peerId = userId === exchange.participant_id ? exchange.peer_id : exchange.participant_id;
    const { rows: [challenge] } = await client.query<{
      user_id: string;
      expired: boolean;
      used: boolean;
    }>(
      `SELECT user_id, expires_at <= clock_timestamp() AS expired,
              challenge_used_at IS NOT NULL AS used
       FROM exchange_confirmations
       WHERE session_id = $1 AND challenge_hash = $2 AND user_id IN ($3, $4)`,
      [sessionId, hashChallenge(code), userId, peerId]
    );
    if (!challenge) throw new PurchaseExchangeError(400, "Invalid code for this exchange. Ask for a current code.");
    if (challenge.user_id === userId) {
      throw new PurchaseExchangeError(400, "Use the other participant’s code to confirm your handoff.");
    }
    if (challenge.used) throw new PurchaseExchangeError(409, "This code has already been used.");
    if (challenge.expired) throw new PurchaseExchangeError(410, "This code has expired. Ask for a new code.");

    // A row belongs to its participant. Status records that person's handoff;
    // challenge columns track the code they issued for the other participant.
    const confirmed = await client.query(
      `INSERT INTO exchange_confirmations (session_id, user_id, status, confirmed_at)
       VALUES ($1, $2, 'CONFIRMED', clock_timestamp())
       ON CONFLICT (session_id, user_id) DO UPDATE
       SET status = 'CONFIRMED', confirmed_at = EXCLUDED.confirmed_at
       WHERE exchange_confirmations.status <> 'CONFIRMED'`,
      [sessionId, userId]
    );
    if (!confirmed.rowCount) throw new PurchaseExchangeError(409, "You have already confirmed this handoff.");

    // Mark the peer's challenge consumed without changing the peer's confirmation status.
    const consumed = await client.query(
      `UPDATE exchange_confirmations SET challenge_used_at = clock_timestamp()
       WHERE session_id = $1 AND user_id = $2 AND expires_at > clock_timestamp()
         AND challenge_used_at IS NULL`,
      [sessionId, peerId]
    );
    if (!consumed.rowCount) throw new PurchaseExchangeError(410, "This code has expired. Ask for a new code.");

    const config = exchangeTypes[kind];
    const recordEvent = (event: "HANDOFF_CONFIRMED" | "EXCHANGE_VERIFIED") => client.query(
      `INSERT INTO transaction_events (actor_id, ${config.sourceColumn}, event_type, details)
       VALUES ($1, $2, $3, jsonb_build_object('session_id', $4::uuid))`,
      [userId, exchange.source_id, `${config.eventPrefix}_${event}`, sessionId]
    );
    await recordEvent("HANDOFF_CONFIRMED");

    const peer = await client.query(
      `SELECT 1 FROM exchange_confirmations WHERE session_id = $1 AND user_id = $2 AND status = 'CONFIRMED'`,
      [sessionId, peerId]
    );
    if (peer.rowCount) {
      await client.query("UPDATE exchange_sessions SET status = 'VERIFIED' WHERE id = $1", [sessionId]);
      await client.query(`UPDATE ${config.sourceTable} SET status = 'COMPLETED' WHERE id = $1`, [exchange.source_id]);
      await client.query("UPDATE listings SET status = $2 WHERE id = ANY($1::uuid[])", [exchange.listing_ids, config.soldStatus]);
      await recordEvent("EXCHANGE_VERIFIED");
      await client.query(
        "DELETE FROM listing_reservations WHERE listing_id = ANY($1::uuid[]) AND session_id = $2",
        [exchange.listing_ids, sessionId]
      );
    }

    const { rows: [progress] } = await client.query(`${config.progress} AND es.id = $2`, [userId, sessionId]);
    return progress;
  });
}
