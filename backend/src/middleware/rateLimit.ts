import { createHash } from "node:crypto";
import type { Request, RequestHandler } from "express";
import type { Pool } from "pg";
import { pool } from "../config/db.js";

interface Quota {
  allowed: boolean;
  remaining: number;
  retryAfter: number;
}

function memoryRateLimitStore() {
  const entries = new Map<string, { count: number; expiresAt: number }>();
  let sweepAt = 0;
  return (key: string, limit: number, seconds: number): Quota => {
    const now = Date.now();
    if (now >= sweepAt) {
      for (const [entryKey, entry] of entries) {
        if (entry.expiresAt <= now) entries.delete(entryKey);
      }
      sweepAt = now + 30_000;
    }
    let entry = entries.get(key);
    if (!entry || entry.expiresAt <= now) {
      if (!entry && entries.size >= 50_000) return { allowed: false, remaining: 0, retryAfter: 30 };
      entry = { count: 0, expiresAt: now + seconds * 1000 };
      entries.set(key, entry);
    }
    const allowed = entry.count < limit;
    if (allowed) entry.count++;
    return { allowed, remaining: limit - entry.count, retryAfter: Math.max(1, Math.ceil((entry.expiresAt - now) / 1000)) };
  };
}

export function postgresRateLimitStore(database: Pool) {
  let sweepAt = 0;
  return async (key: string, limit: number, seconds: number): Promise<Quota> => {
    const now = Date.now();
    if (now >= sweepAt) {
      sweepAt = now + 5 * 60_000;
      void database.query("DELETE FROM api_rate_limits WHERE expires_at <= clock_timestamp()")
        .catch(() => console.error("API rate-limit cleanup failed"));
    }

    const { rows: [entry] } = await database.query<{ request_count: number; retry_after: number }>(
      `INSERT INTO api_rate_limits (bucket_key, request_count, expires_at)
       VALUES ($1, 1, clock_timestamp() + $2::int * interval '1 second')
       ON CONFLICT (bucket_key) DO UPDATE SET
         request_count = CASE WHEN api_rate_limits.expires_at <= clock_timestamp()
                              THEN 1 ELSE api_rate_limits.request_count + 1 END,
         expires_at = CASE WHEN api_rate_limits.expires_at <= clock_timestamp()
                           THEN clock_timestamp() + $2::int * interval '1 second' ELSE api_rate_limits.expires_at END
       WHERE api_rate_limits.expires_at <= clock_timestamp() OR api_rate_limits.request_count < $3
       RETURNING request_count, ceil(extract(epoch FROM expires_at - clock_timestamp()))::int AS retry_after`,
      [key, seconds, limit]
    );
    if (entry) return { allowed: true, remaining: limit - entry.request_count, retryAfter: Math.max(1, entry.retry_after) };

    const { rows: [blocked] } = await database.query<{ retry_after: number }>(
      `SELECT ceil(extract(epoch FROM expires_at - clock_timestamp()))::int AS retry_after
       FROM api_rate_limits WHERE bucket_key = $1`,
      [key]
    );
    return { allowed: false, remaining: 0, retryAfter: Math.max(1, blocked?.retry_after ?? 1) };
  };
}

const memoryStore = memoryRateLimitStore();
const postgresStore = postgresRateLimitStore(pool);
export const clientIp = (req: Request) => req.ip ?? req.socket.remoteAddress ?? "unknown";

function limitRequests(scope: string, limit: number, seconds: number, identity: (req: Request) => string | undefined): RequestHandler {
  return async (req, res, next) => {
    const subject = identity(req);
    if (!subject) return next();
    const key = createHash("sha256").update(scope).update("\0").update(subject).digest("hex");
    try {
      const quota = process.env.NODE_ENV === "production" || process.env.RATE_LIMIT_STORE === "postgres"
        ? await postgresStore(key, limit, seconds)
        : memoryStore(key, limit, seconds);
      res.set({
        "RateLimit-Limit": String(limit),
        "RateLimit-Remaining": String(quota.remaining),
        "RateLimit-Reset": String(quota.retryAfter)
      });
      if (!quota.allowed) {
        res.set("Retry-After", String(quota.retryAfter));
        res.status(429).json({ success: false, message: "Too many requests. Wait and try again." });
        return;
      }
      next();
    } catch {
      console.error("API rate-limit store unavailable");
      res.status(503).json({ success: false, message: "Temporarily unavailable. Try again." });
    }
  };
}

export function limitByIp(scope: string, limit: number, seconds: number) {
  return limitRequests(scope, limit, seconds, clientIp);
}

export function limitByAccount(scope: string, limit: number, seconds: number) {
  return limitRequests(scope, limit, seconds, (req) => req.authUserId);
}

export const limitLoginEmail = limitRequests("login-email-ip", 10, 15 * 60, (req) => {
  const email: unknown = req.body?.email;
  return typeof email === "string" && email.length <= 255
    ? `${clientIp(req)}\0${email.trim().toLowerCase()}`
    : undefined;
});
