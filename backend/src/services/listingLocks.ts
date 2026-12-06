import type { PoolClient } from "pg";

export function lockListings(client: PoolClient, ids: string[]) {
  return client.query<{ id: string; owner_id: string; listing_type: string; status: string }>(
    `SELECT id, owner_id, listing_type, status
     FROM listings WHERE id = ANY($1::uuid[]) ORDER BY id FOR UPDATE`,
    [ids]
  );
}
