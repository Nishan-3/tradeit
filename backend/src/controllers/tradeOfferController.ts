import type { Request, RequestHandler } from "express";
import { createTradeOfferSchema, tradeOfferIdSchema } from "../schemas/tradeOfferSchema.js";
import type { TradeOfferDecision } from "../schemas/tradeOfferSchema.js";
import { getOwnListings } from "../services/listingService.js";
import { createTradeOffer, decideTradeOffer, getTradeOffer, getTradeOffers, TradeOfferError } from "../services/tradeOfferService.js";

function handleTrade(action: (req: Request, userId: string) => Promise<object>, status = 200): RequestHandler {
  return async (req, res) => {
    if (!req.authUserId) {
      res.status(401).json({ success: false, message: "Authentication required." });
      return;
    }
    try {
      res.status(status).json({ success: true, ...await action(req, req.authUserId) });
    } catch (error) {
      if (error instanceof TradeOfferError) {
        res.status(error.status).json({ success: false, message: error.message });
      } else {
        console.error("Trade offer request failed:", error);
        res.status(500).json({ success: false, message: "Unable to process the trade offer." });
      }
    }
  };
}

function withTradeId(action: (id: string, userId: string) => Promise<object>): RequestHandler {
  return (req, res, next) => {
    const id = tradeOfferIdSchema.safeParse(req.params.id);
    if (!id.success) {
      res.status(400).json({ success: false, message: "Invalid trade offer ID." });
      return;
    }
    return handleTrade((_req, userId) => action(id.data, userId))(req, res, next);
  };
}

export const createTradeOfferController: RequestHandler = (req, res, next) => {
  const result = createTradeOfferSchema.safeParse(req.body);
  if (!result.success) {
    res.status(400).json({ success: false, message: "Choose two different valid listings." });
    return;
  }
  return handleTrade(async (_req, userId) => ({ tradeOffer: await createTradeOffer(userId, result.data) }), 201)(req, res, next);
};

export const eligibleListingsController = handleTrade(async (_req, userId) => ({
  listings: await getOwnListings(userId, true)
}));

export function tradeOffersController(direction: "incoming" | "outgoing") {
  return handleTrade(async (_req, userId) => ({ tradeOffers: await getTradeOffers(userId, direction) }));
}

export const tradeOfferDetailsController = withTradeId(async (id, userId) => ({
  tradeOffer: await getTradeOffer(userId, id)
}));

export function decideTradeOfferController(decision: TradeOfferDecision) {
  return withTradeId((id, userId) => decideTradeOffer(userId, id, decision));
}
