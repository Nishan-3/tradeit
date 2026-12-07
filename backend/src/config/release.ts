import { StartupError } from "./startupError.js";
import { createHash, timingSafeEqual } from "node:crypto";
import { pool } from "./db.js";

export function validateStartup() {
  const port = Number(process.env.PORT ?? 4000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new StartupError("Invalid PORT.");
  if (process.env.NODE_ENV === "production" && !/^[A-Za-z0-9_-]{32,128}$/.test(process.env.BETA_INVITE_CODE ?? "")) {
    throw new StartupError("BETA_INVITE_CODE must contain 32–128 letters, digits, underscores, or hyphens in production.");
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

const readinessChecks = {
  users: "to_regclass('public.users') IS NOT NULL",
  auth_sessions: "to_regclass('public.auth_sessions') IS NOT NULL",
  listings_active_search_idx: "to_regclass('public.listings_active_search_idx') IS NOT NULL",
  api_rate_limits: "to_regclass('public.api_rate_limits') IS NOT NULL",
  conversations: "to_regclass('public.conversations') IS NOT NULL",
  messages: "to_regclass('public.messages') IS NOT NULL",
  "exchange_confirmations.challenge_used_at": `EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema='public' AND table_name='exchange_confirmations' AND column_name='challenge_used_at'
  )`
};
const readinessQuery = "SELECT " + Object.entries(readinessChecks)
  .map(([name, condition]) => `${condition} AS "${name}"`)
  .join(", ");

export async function verifyDatabase() {
  const { rows: [row] } = await pool.query<Record<string, boolean>>(readinessQuery);
  const missing = Object.keys(readinessChecks).filter((name) => row?.[name] !== true);
  if (missing.length) {
    throw new StartupError(`PostgreSQL schema is incomplete or inaccessible. Missing readiness markers: ${missing.join(", ")}.`);
  }
}
