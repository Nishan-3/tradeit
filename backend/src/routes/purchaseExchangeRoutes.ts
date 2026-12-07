import { json, Router } from "express";
import type { ErrorRequestHandler, RequestHandler } from "express";
import { exchangeControllers } from "../controllers/purchaseExchangeController.js";
import type { ExchangeKind } from "../services/purchaseExchangeService.js";
import { requireAuth } from "../middleware/requireAuth.js";

import { limitByAccount } from "../middleware/rateLimit.js";

const parseJson = json({ limit: "1kb", inflate: false });

const requireJson: RequestHandler = (req, res, next) => {
  if (!req.is("application/json")) {
    res.status(415).json({ success: false, message: "Send the request as JSON." });
    return;
  }

  parseJson(req, res, (error?: { status?: number }) => {
    if (error) {
      res.status(error.status === 413 || error.status === 415 ? error.status : 400).json({ success: false, message: "Invalid JSON request." });
      return;
    }
    next();
  });
};

// The same account buckets apply across purchase and trade endpoints.
const limitChallenge = limitByAccount("handoff-challenge", 12, 60);
const limitConfirm = limitByAccount("handoff-confirm", 30, 60);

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
