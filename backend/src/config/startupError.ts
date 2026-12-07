// Only use this error for diagnostics composed from application-owned text.
export class StartupError extends Error {}

export function databaseStartupError(error: unknown): StartupError {
  const { code, message } = (error ?? {}) as { code?: unknown; message?: unknown };
  switch (code) {
    case "ENOTFOUND":
    case "EAI_AGAIN":
      return new StartupError("PostgreSQL hostname could not be resolved. Check the internal URL and Render region/account.");
    case "ETIMEDOUT":
    case "ECONNREFUSED":
    case "ECONNRESET":
    case "EHOSTUNREACH":
    case "ENETUNREACH":
      return new StartupError("PostgreSQL connection failed. Check database status and private network connectivity.");
    case "28P01":
    case "28000":
      return new StartupError("PostgreSQL authentication failed. Check the database user and credentials in DATABASE_URL.");
    case "3D000":
      return new StartupError("PostgreSQL database does not exist. Check the database name in DATABASE_URL.");
    case "42501":
      return new StartupError("PostgreSQL denied access during the readiness check. Check database role permissions.");
    case "53300":
    case "57P03":
      return new StartupError("PostgreSQL is temporarily unable to accept connections. Check database status and connection limits.");
    case "57014":
      return new StartupError("PostgreSQL readiness query timed out.");
  }
  if (message === "Connection terminated due to connection timeout" || message === "timeout exceeded when trying to connect") {
    return new StartupError("PostgreSQL connection timed out. Check database status and private network connectivity.");
  }
  if (message === "The server does not support SSL connections" || message === "There was an error establishing an SSL connection" ||
      (typeof code === "string" && /^(ERR_(TLS|SSL)_|CERT_|DEPTH_ZERO_SELF_SIGNED_CERT$|SELF_SIGNED_CERT_IN_CHAIN$|UNABLE_TO_VERIFY_LEAF_SIGNATURE$|UNABLE_TO_GET_ISSUER_CERT)/.test(code))) {
    return new StartupError("PostgreSQL TLS negotiation or certificate validation failed. Check DATABASE_URL and DB_SSLMODE.");
  }
  return new StartupError("PostgreSQL connection or readiness query failed. Check database status, credentials, and permissions.");
}
