import { pool } from "../config/db.js";

export class MessagingError extends Error {
  constructor(public readonly status: 400 | 404 | 409, message: string) {
    super(message);
  }
}

const participant = "$1 IN (c.first_user_id, c.second_user_id)";
const inboxFields = `
  SELECT c.id, c.listing_id, COALESCE(l.title, c.listing_title) AS listing_title,
         image.image_url AS listing_image_url, c.updated_at,
         COALESCE(p.display_name, 'TradeIt member') AS participant_name, p.avatar_url AS participant_avatar_url,
         left(last.body, 140) AS last_message, last.created_at AS last_message_at
  FROM conversations c
  LEFT JOIN listings l ON l.id = c.listing_id
  LEFT JOIN profiles p ON p.user_id = CASE WHEN c.first_user_id = $1 THEN c.second_user_id ELSE c.first_user_id END
  LEFT JOIN LATERAL (
    SELECT image_url FROM listing_images WHERE listing_id = l.id ORDER BY position, id LIMIT 1
  ) image ON true
  LEFT JOIN messages last ON last.conversation_id = c.id AND last.message_number = c.last_message_number
  WHERE ${participant}`;

export async function startConversation(userId: string, listingId: string) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN ISOLATION LEVEL READ COMMITTED");
    const { rows: [listing] } = await client.query<{ owner_id: string; title: string; status: string }>(
      "SELECT owner_id, title, status FROM listings WHERE id = $1 FOR SHARE", [listingId]
    );
    if (!listing) throw new MessagingError(404, "Listing not found.");
    if (listing.owner_id === userId) throw new MessagingError(400, "You can’t message yourself.");

    const pair = [userId, listing.owner_id, listingId];
    const find = () => client.query<{ id: string }>(
      `SELECT id FROM conversations
       WHERE first_user_id = least($1::uuid, $2::uuid) AND second_user_id = greatest($1::uuid, $2::uuid) AND listing_id = $3`,
      pair
    );
    const { rows: [existing] } = await find();
    if (existing) {
      await client.query("COMMIT");
      return { id: existing.id, created: false };
    }
    if (listing.status !== "ACTIVE") throw new MessagingError(409, "This listing is no longer accepting new conversations.");

    const { rows: [created] } = await client.query<{ id: string }>(
      `INSERT INTO conversations (first_user_id, second_user_id, listing_id, listing_title)
       VALUES (least($1::uuid, $2::uuid), greatest($1::uuid, $2::uuid), $3, $4)
       ON CONFLICT (first_user_id, second_user_id, listing_id) DO NOTHING RETURNING id`,
      [...pair, listing.title]
    );
    const id = created?.id ?? (await find()).rows[0]!.id;
    await client.query("COMMIT");
    return { id, created: Boolean(created) };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function getInbox(userId: string, page: number, limit: number) {
  const { rows } = await pool.query(
    `${inboxFields} ORDER BY c.updated_at DESC, c.id DESC LIMIT $2 OFFSET $3`,
    [userId, limit + 1, (page - 1) * limit]
  );
  return { conversations: rows.slice(0, limit), hasMore: rows.length > limit };
}

interface Message {
  id: string;
  body: string;
  created_at: string;
  is_mine: boolean;
}

export async function getMessages(userId: string, conversationId: string, cursor: {
  before?: string | undefined; after?: string | undefined; limit: number;
}) {
  const ascending = cursor.after !== undefined;
  const order = ascending ? "ASC" : "DESC";
  const comparison = ascending ? ">" : "<";
  const { rows: [row] } = await pool.query<{ conversation: object; messages: Message[] }>(
    `WITH summary AS (${inboxFields} AND c.id = $2)
     SELECT row_to_json(summary) AS conversation,
            COALESCE(page.items, '[]'::json) AS messages
     FROM summary
     JOIN conversations c ON c.id = summary.id
     CROSS JOIN LATERAL (
       SELECT json_agg(json_build_object(
         'id', item.message_number::text, 'body', item.body, 'created_at', item.created_at,
         'is_mine', item.sender_is_first = (c.first_user_id = $1)
       ) ORDER BY item.message_number ${order}) AS items
       FROM (
         SELECT message_number, body, created_at, sender_is_first FROM messages
         WHERE conversation_id = c.id AND ($3::bigint IS NULL OR message_number ${comparison} $3)
         ORDER BY message_number ${order} LIMIT $4
       ) item
     ) page`,
    [userId, conversationId, cursor.after ?? cursor.before ?? null, cursor.limit + 1]
  );
  if (!row) throw new MessagingError(404, "Conversation not found.");
  const messages = row.messages.slice(0, cursor.limit);
  if (!ascending) messages.reverse();
  return { conversation: row.conversation, messages, hasMore: row.messages.length > cursor.limit };
}

export async function sendMessage(userId: string, conversationId: string, body: string) {
  // The conversation update serializes sends. A cursor can never skip an earlier uncommitted message.
  const { rows: [message] } = await pool.query<Message>(
    `WITH next AS (
       UPDATE conversations c
       SET last_message_number = last_message_number + 1, updated_at = clock_timestamp()
       WHERE c.id = $2 AND ${participant}
       RETURNING c.id, c.last_message_number, c.updated_at, (c.first_user_id = $1) AS sender_is_first
     )
     INSERT INTO messages (conversation_id, message_number, created_at, sender_is_first, body)
     SELECT id, last_message_number, updated_at, sender_is_first, $3 FROM next
     RETURNING message_number::text AS id, body, created_at, true AS is_mine`,
    [userId, conversationId, body]
  );
  if (!message) throw new MessagingError(404, "Conversation not found.");
  return message;
}
