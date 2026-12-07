import "dotenv/config";
import { checkServerIdentity } from "node:tls";
import pg from "pg";

function databaseConfig(): pg.PoolConfig {
  const { NODE_ENV, DATABASE_URL, DB_SSLMODE, DB_TLS_CA, DB_TLS_SERVER_NAME } = process.env;
  const production = NODE_ENV === "production";
  if (production && (!DATABASE_URL || DB_SSLMODE !== "verify-full")) {
    throw new Error("Production requires DATABASE_URL and DB_SSLMODE=verify-full.");
  }
  if (DB_SSLMODE && !["disable", "verify-full"].includes(DB_SSLMODE)) {
    throw new Error("Invalid DB_SSLMODE.");
  }
  if (DATABASE_URL) {
    let url: URL;
    try {
      url = new URL(DATABASE_URL);
    } catch {
      throw new Error("Invalid DATABASE_URL.");
    }
    if (!["postgres:", "postgresql:"].includes(url.protocol) || !url.hostname || url.pathname.length <= 1 ||
        [...url.searchParams.keys()].some((key) => key.toLowerCase().startsWith("ssl"))) {
      throw new Error("DATABASE_URL must identify a database and omit SSL parameters.");
    }
  }
  return {
    ...(DATABASE_URL ? { connectionString: DATABASE_URL } : {
      host: process.env.DB_HOST,
      port: Number(process.env.DB_PORT ?? 5432),
      database: process.env.DB_NAME,
      user: process.env.DB_USER,
      password: process.env.DB_PASSWORD || undefined
    }),
    ssl: DB_SSLMODE === "verify-full" ? {
      rejectUnauthorized: true,
      ...(DB_TLS_CA ? { ca: DB_TLS_CA.replace(/\\n/g, "\n") } : {}),
      ...(DB_TLS_SERVER_NAME ? { checkServerIdentity: (_host: string, cert: Parameters<typeof checkServerIdentity>[1]) =>
        checkServerIdentity(DB_TLS_SERVER_NAME, cert) } : {})
    } : false,
    connectionTimeoutMillis: 5000,
    idleTimeoutMillis: 30_000,
    statement_timeout: 15_000
  };
}

export const pool = new pg.Pool(databaseConfig());
pool.on("error", () => console.error("Database pool connection error"));
