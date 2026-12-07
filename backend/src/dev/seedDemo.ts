import "dotenv/config";
import { spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import argon2 from "argon2";
import pg from "pg";
import { demoListings, demoSellers } from "./demoCatalog.js";
import { demoIllustration, demoPhoto } from "./demoImages.js";

class SeedError extends Error {}

function demoId(kind: string, key: string) {
  const hex = createHash("sha256").update(`tradeit-local-demo-v1:${kind}:${key}`).digest("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

function assertLocalConfiguration() {
  const { NODE_ENV, DB_HOST, DB_PORT, DB_NAME, DB_USER } = process.env;
  if ((NODE_ENV !== undefined && NODE_ENV !== "development") ||
      !["localhost", "127.0.0.1"].includes(DB_HOST ?? "") ||
      (DB_PORT ?? "5432") !== "5432" || DB_NAME !== "tradeit_db" || !DB_USER) {
    throw new SeedError("Demo seeding is limited to the configured local development tradeit_db on 127.0.0.1:5432.");
  }
  const listener = spawnSync("/usr/sbin/lsof", ["-nP", "-iTCP@127.0.0.1:5432", "-sTCP:LISTEN", "-Fc"], {
    encoding: "utf8", timeout: 3000
  });
  const processes = listener.stdout?.split("\n").filter((line) => line.startsWith("c"));
  if (listener.status !== 0 || !processes?.length || processes.some((line) => line !== "cpostgres")) {
    throw new SeedError("Port 5432 must be served directly by a local PostgreSQL process.");
  }
}

function counts() {
  return { inserted: 0, skipped: 0, updated: 0 };
}

async function seedDemo() {
  assertLocalConfiguration();
  // Use a literal loopback address rather than configured DNS or a database URL.
  const pool = new pg.Pool({
    host: "127.0.0.1", port: 5432, database: "tradeit_db",
    user: process.env.DB_USER, password: process.env.DB_PASSWORD || undefined,
    ssl: false, connectionTimeoutMillis: 3000, max: 1
  });
  try {
    const client = await pool.connect();
    try {
      const { rows: [identity] } = await client.query<{ verified: boolean }>(
        `SELECT (current_database() = 'tradeit_db'
          AND inet_server_addr() = '127.0.0.1'::inet AND inet_client_addr() = '127.0.0.1'::inet
          AND inet_server_port() = 5432 AND current_schema() = 'public'
          AND version() LIKE '%Postgres.app%' AND NOT pg_is_in_recovery()
          AND current_setting('transaction_read_only') = 'off') AS verified`
      );
      if (!identity?.verified) throw new SeedError("The expected local Postgres.app development database could not be verified.");

      await client.query("BEGIN");
      try {
        await client.query("SET LOCAL lock_timeout = '5s'");
        await client.query("SET LOCAL search_path = public");
        // Serialize reruns across shell processes.
        await client.query("SELECT pg_advisory_xact_lock(734109, 1)");

        const report = { accounts: counts(), profiles: counts(), listings: counts(), images: counts() };
        const now = Date.now();
        for (const [index, seller] of demoSellers.entries()) {
          const id = demoId("account", seller.key);
          const email = `tradeit-demo+${seller.key}@example.invalid`;
          const { rows } = await client.query<{ id: string; email: string }>(
            "SELECT id, email FROM users WHERE id = $1 OR email = $2", [id, email]
          );
          if (rows.some((row) => row.id !== id || row.email !== email)) {
            throw new SeedError("A demo account identity conflicts with an existing record. No seed changes were committed.");
          }
          if (rows.length) report.accounts.skipped++;
          else {
            const secret = randomBytes(48);
            let passwordHash: string;
            try {
              passwordHash = await argon2.hash(secret, { type: argon2.argon2id });
            } finally {
              secret.fill(0);
            }
            const createdAt = new Date(now - (90 + index * 21) * 86_400_000);
            await client.query(
              "INSERT INTO users (id,email,password_hash,created_at,updated_at) VALUES ($1,$2,$3,$4,$4)",
              [id, email, passwordHash, createdAt]
            );
            report.accounts.inserted++;
          }

          const profile = await client.query(
            `INSERT INTO profiles (user_id,display_name,bio,created_at)
             SELECT id,$2,$3,created_at FROM users WHERE id = $1 ON CONFLICT (user_id) DO NOTHING`,
            [id, seller.name, seller.bio]
          );
          report.profiles[profile.rowCount ? "inserted" : "skipped"]++;
        }

        for (const [index, [key, seller, title, type, price, kind, description]] of demoListings.entries()) {
          const id = demoId("listing", key);
          const ownerId = demoId("account", seller);
          const { rows: [existing] } = await client.query<{ owner_id: string }>(
            "SELECT owner_id FROM listings WHERE id = $1", [id]
          );
          if (existing && existing.owner_id !== ownerId) {
            throw new SeedError("A demo listing ID conflicts with an existing listing. No seed changes were committed.");
          }
          if (existing) report.listings.skipped++;
          else {
            const createdAt = new Date(now - (index * 431 + 47) * 60_000);
            await client.query(
              `INSERT INTO listings (id,owner_id,title,description,price,listing_type,status,created_at,updated_at)
               VALUES ($1,$2,$3,$4,$5,$6,'ACTIVE',$7,$7)`,
              [id, ownerId, title, `Demo listing. ${description}`, price, type, createdAt]
            );
            report.listings.inserted++;
          }

          const illustration = demoIllustration(kind, index);
          const photo = await demoPhoto(key);
          const imageId = demoId("image", key);
          if (photo) {
            const upgraded = await client.query(
              `UPDATE listing_images SET image_url = $4
               WHERE id = $1 AND listing_id = $2 AND position = 0
                 AND cloudinary_public_id IS NULL AND image_url = $3`,
              [imageId, id, illustration, photo]
            );
            if (upgraded.rowCount) {
              report.images.updated++;
              continue;
            }
          }

          const image = await client.query(
            `INSERT INTO listing_images (id,listing_id,image_url,position)
             VALUES ($1,$2,$3,0) ON CONFLICT (listing_id,position) DO NOTHING`,
            [imageId, id, photo ?? illustration]
          );
          report.images[image.rowCount ? "inserted" : "skipped"]++;
        }
        await client.query("COMMIT");
        console.log("TradeIt demo seed committed to local tradeit_db at 127.0.0.1:5432.");
        console.table(report);
      } catch (error) {
        await client.query("ROLLBACK");
        throw error;
      }
    } finally {
      client.release();
    }
  } finally {
    await pool.end();
  }
}

try {
  await seedDemo();
} catch (error) {
  const code = (error as { code?: string } | undefined)?.code;
  console.error(error instanceof SeedError ? error.message :
    `Demo seed failed${code && /^[A-Z0-9]{5}$/.test(code) ? ` (SQLSTATE ${code})` : ""}. Check local database state before retrying.`);
  process.exitCode = 1;
}
