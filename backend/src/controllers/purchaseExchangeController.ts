import type { RequestHandler } from "express";
import { confirmPurchaseHandoffSchema, purchaseExchangeIdSchema } from "../schemas/purchaseExchangeSchema.js";
import {
  confirmHandoff, getExchanges, PurchaseExchangeError, rotateChallenge
} from "../services/purchaseExchangeService.js";

import type { ExchangeKind } from "../services/purchaseExchangeService.js";

function handlePurchaseExchange(action: (userId: string, request: Parameters<RequestHandler>[0]) => Promise<object>): RequestHandler {
  return async (req, res) => {
    if (!req.authUserId) {
      res.status(401).json({ success: false, message: "Authentication required" });
      return;
    }

    try {
      res.json({ success: true, ...await action(req.authUserId, req) });
    } catch (error) {
      if (error instanceof PurchaseExchangeError) {
        res.status(error.status).json({ success: false, message: error.message });
        return;
      }

      // Do not log request bodies or database error details on handoff endpoints.
      console.error("Exchange request failed");
      res.status(500).json({ success: false, message: "Unable to process the exchange." });
    }
  };
}

function parseExchangeId(id: unknown) {
  const result = purchaseExchangeIdSchema.safeParse(id);
  if (!result.success) throw new PurchaseExchangeError(400, "Invalid exchange ID.");
  return result.data;
}

export function exchangeControllers(kind: ExchangeKind) {
  return {
    list: handlePurchaseExchange(async (userId) => ({ exchanges: await getExchanges(kind, userId) })),
    challenge: handlePurchaseExchange(async (userId, req) => ({
      challenge: await rotateChallenge(kind, userId, parseExchangeId(req.params.id))
    })),
    confirm: handlePurchaseExchange(async (userId, req) => {
      const sessionId = parseExchangeId(req.params.id);
      const result = confirmPurchaseHandoffSchema.safeParse(req.body);
      if (!result.success) {
        throw new PurchaseExchangeError(400, "Enter a valid code and explicitly confirm the handoff.");
      }
      return { exchange: await confirmHandoff(kind, userId, sessionId, result.data.code) };
    })
  };
}
