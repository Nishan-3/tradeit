import { StartupError } from "../config/startupError.js";
import cors from "cors";
import type { ErrorRequestHandler, Express, RequestHandler } from "express";
import multer from "multer";

const safeMethods = new Set(["GET", "HEAD", "OPTIONS"]);
const csrfHeader = "X-TradeIt-Request";

function configuredOrigins(production: boolean) {
  const values = process.env.APP_ORIGINS?.split(",").map((value) => value.trim()).filter(Boolean)
    ?? (production ? [] : ["http://localhost:5173", "http://127.0.0.1:5173"]);
  if (!values.length) throw new StartupError("Configure APP_ORIGINS with the frontend origins.");
  return new Set(values.map((value) => {
    let url: URL;
    try { url = new URL(value); } catch { throw new StartupError("APP_ORIGINS contains an invalid origin."); }
    if (!["http:", "https:"].includes(url.protocol) || url.username || url.password ||
        url.pathname !== "/" || url.search || url.hash || (production && url.protocol !== "https:")) {
      throw new StartupError("APP_ORIGINS must contain exact origins and use HTTPS in production.");
    }
    return url.origin;
  }));
}

export function configureApiSecurity(app: Express) {
  const production = process.env.NODE_ENV === "production";
  const origins = configuredOrigins(production);
  const proxies = process.env.TRUST_PROXY?.split(",").map((value) => value.trim()).filter(Boolean);
  if (proxies?.length) app.set("trust proxy", proxies.length === 1 && proxies[0] === "1" ? 1 : proxies);

  app.disable("x-powered-by");
  app.use("/api", (_req, res, next) => {
    res.set({
      "Cache-Control": "no-store",
      "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
      "X-Content-Type-Options": "nosniff",
      "X-Frame-Options": "DENY",
      "Referrer-Policy": "no-referrer"
    });
    if (production) res.set("Strict-Transport-Security", "max-age=31536000");
    res.vary("Origin");
    next();
  });
  app.use("/api", cors({
    origin: (origin, callback) => callback(null, origin !== undefined && origins.has(origin)),
    credentials: true,
    methods: ["GET", "HEAD", "POST", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", csrfHeader],
    exposedHeaders: ["RateLimit-Limit", "RateLimit-Remaining", "RateLimit-Reset", "Retry-After"]
  }));

  const requireFirstParty: RequestHandler = (req, res, next) => {
    if (safeMethods.has(req.method)) return next();
    const origin = req.get("Origin");
    if (req.get(csrfHeader) !== "1" || (origin !== undefined && !origins.has(origin)) ||
        (!origin && req.get("Sec-Fetch-Site") === "cross-site")) {
      res.status(403).json({ success: false, message: "Request origin could not be verified." });
      return;
    }
    next();
  };
  app.use("/api", requireFirstParty);
}

export const handleApiError: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) return next(error);
  if (error instanceof multer.MulterError) {
    const status = error.code === "LIMIT_FILE_SIZE" ? 413 : 400;
    res.status(status).json({
      success: false,
      message: status === 413 ? "Uploaded file exceeds the size limit." : "Invalid image upload."
    });
    return;
  }
  const status = (error as { status?: number } | undefined)?.status;
  if (status === 400 || status === 413 || status === 415) {
    res.status(status).json({
      success: false, message: status === 413 ? "Request body exceeds the size limit." : "Invalid request body."
    });
    return;
  }
  console.error("Unhandled API request error");
  res.status(500).json({ success: false, message: "Unable to process the request." });
};
