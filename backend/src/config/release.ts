import { createHash, timingSafeEqual } from "node:crypto";
import { pool } from "./db.js";

export function validateStartup() {
  const port = Number(process.env.PORT ?? 4000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid PORT.");
  if (process.env.NODE_ENV === "production" && !/^[A-Za-z0-9_-]{32,128}$/.test(process.env.BETA_INVITE_CODE ?? "")) {
    throw new Error("Production requires a high-entropy BETA_INVITE_CODE.");
  }
  return port;
}

export function betaInviteValid(code?: string) {
  if (process.env.NODE_ENV !== "production") return true;
  const expected = process.env.BETA_INVITE_CODE;
  if (!expected || !code) return false;
  const digest = (value: string) => createHash("sha256").update(value).digest();
  return timingSafeEqual(digest(code), digest(expected));
}

export async function verifyDatabase() {
  const { rows: [row] } = await pool.query<{ ready: boolean }>(
    `SELECT
       to_regclass('public.users') IS NOT NULL
       AND to_regclass('public.auth_sessions') IS NOT NULL
       AND to_regclass('public.listings_active_search_idx') IS NOT NULL
       AND to_regclass('public.api_rate_limits') IS NOT NULL
       AND to_regclass('public.conversations') IS NOT NULL
       AND to_regclass('public.messages') IS NOT NULL
       AND EXISTS (
         SELECT 1 FROM information_schema.columns
         WHERE table_schema='public' AND table_name='exchange_confirmations' AND column_name='challenge_used_at'
       ) AS ready`
  );
  if (!row?.ready) throw new Error("Database initialization is incomplete.");
}
