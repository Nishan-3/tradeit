import { json, Router } from "express";
import type { ErrorRequestHandler, RequestHandler } from "express";
import { exchangeControllers } from "../controllers/purchaseExchangeController.js";
import type { ExchangeKind } from "../services/purchaseExchangeService.js";
import { requireAuth } from "../middleware/requireAuth.js";

const parseJson = json({ limit: "1kb" });

const requireJson: RequestHandler = (req, res, next) => {
  if (!req.is("application/json")) {
    res.status(415).json({ success: false, message: "Send the request as JSON." });
    return;
  }

  parseJson(req, res, (error?: { status?: number }) => {
    if (error) {
      res.status(error.status === 413 ? 413 : 400).json({ success: false, message: "Invalid JSON request." });
      return;
    }
    next();
  });
};

function limitHandoffRequests(maxRequests: number): RequestHandler {
  const requestsByUser = new Map<string, number>();
  const windowMs = 60_000;
  let resetsAt = 0;

  return (req, res, next) => {
    const userId = req.authUserId;
    if (!userId) {
      res.status(401).json({ success: false, message: "Authentication required." });
      return;
    }

    const now = Date.now();
    if (now >= resetsAt) {
      requestsByUser.clear();
      resetsAt = now + windowMs;
    }

    const requests = requestsByUser.get(userId) ?? 0;
    // Bound memory without evicting an account's active limit.
    if (requests >= maxRequests || (requests === 0 && requestsByUser.size >= 10_000)) {
      res.set("Retry-After", String(Math.ceil((resetsAt - now) / 1000)));
      res.status(429).json({ success: false, message: "Too many requests. Wait a minute and try again." });
      return;
    }

    requestsByUser.set(userId, requests + 1);
    next();
  };
}

// Share the per-account limits across purchase and trade endpoints.
const limitChallenge = limitHandoffRequests(12);
const limitConfirm = limitHandoffRequests(30);

function exchangeRouter(kind: ExchangeKind) {
  const router = Router();
  const controllers = exchangeControllers(kind);
  router.use((_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  }, requireAuth);

  router.get("/", controllers.list);
  router.post("/:id/challenge", limitChallenge, requireJson, controllers.challenge);
  router.post("/:id/confirm", limitConfirm, requireJson, controllers.confirm);

  router.use((_req, res) => {
    res.status(404).json({ success: false, message: "Exchange endpoint not found." });
  });

  const handleRouteError: ErrorRequestHandler = (_error, _req, res, _next) => {
    res.status(500).json({ success: false, message: "Unable to process the exchange." });
  };
  router.use(handleRouteError);
  return router;
}

export const tradeExchangeRoutes = exchangeRouter("trade");
export default exchangeRouter("purchase");
