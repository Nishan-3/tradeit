import "dotenv/config";
import { checkServerIdentity } from "node:tls";
import pg from "pg";

export function databaseConfig(env: NodeJS.ProcessEnv = process.env): pg.PoolConfig {
  const { NODE_ENV, DATABASE_URL, DB_SSLMODE, DB_TLS_CA, DB_TLS_SERVER_NAME, RENDER } = env;
  const production = NODE_ENV === "production";
  const renderInternal = DB_SSLMODE === "render-internal";
  if (production && env.NODE_TLS_REJECT_UNAUTHORIZED === "0") {
    throw new Error("Production requires global TLS verification.");
  }
  if (production && (!DATABASE_URL || (!renderInternal && DB_SSLMODE !== "verify-full"))) {
    throw new Error("Production requires DATABASE_URL and a secure DB_SSLMODE.");
  }
  if (DB_SSLMODE && !["disable", "verify-full", "render-internal"].includes(DB_SSLMODE)) {
    throw new Error("Invalid DB_SSLMODE.");
  }
  if (renderInternal && (RENDER !== "true" || !DATABASE_URL || DB_TLS_CA || DB_TLS_SERVER_NAME)) {
    throw new Error("Render internal mode requires Render, DATABASE_URL, and no TLS overrides.");
  }

  let connectionString: string | undefined;
  if (DATABASE_URL) {
    let url: URL;
    try {
      url = new URL(DATABASE_URL);
    } catch {
      throw new Error("Invalid DATABASE_URL.");
    }
    if (!["postgres:", "postgresql:"].includes(url.protocol) || !url.hostname ||
        url.pathname.length <= 1 || url.hash) {
      throw new Error("DATABASE_URL must identify a database.");
    }
    const params = [...url.searchParams];
    // Render may copy a URL with sslmode=require. The explicit pool policy wins.
    if (params.length > 0 && !(params.length === 1 && params[0]?.[0] === "sslmode" &&
        ["require", "verify-full"].includes((params[0]?.[1] ?? "")) &&
        (renderInternal || DB_SSLMODE === "verify-full"))) {
      throw new Error("Unsupported DATABASE_URL parameters.");
    }
    if (renderInternal && (!/^dpg-[a-z0-9]+(?:-[a-z0-9]+)*$/.test(url.hostname) ||
        (url.port && url.port !== "5432"))) {
      throw new Error("Render internal mode requires a private Render PostgreSQL hostname on port 5432.");
    }
    url.search = "";
    connectionString = url.toString();
  }
  return {
    ...(connectionString ? { connectionString } : {
      host: env.DB_HOST,
      port: Number(env.DB_PORT ?? 5432),
      database: env.DB_NAME,
      user: env.DB_USER,
      password: env.DB_PASSWORD || undefined
    }),
    ssl: renderInternal ? { rejectUnauthorized: false, minVersion: "TLSv1.2" } :
      DB_SSLMODE === "verify-full" ? {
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
