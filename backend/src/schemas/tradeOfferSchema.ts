import { z } from "zod";

export const tradeOfferIdSchema = z.uuid();
export const createTradeOfferSchema = z.strictObject({
  offeredListingId: z.uuid().transform((id) => id.toLowerCase()),
  requestedListingId: z.uuid().transform((id) => id.toLowerCase())
}).refine(
  ({ offeredListingId, requestedListingId }) => offeredListingId !== requestedListingId,
  "Choose two different listings."
);

export type CreateTradeOfferInput = z.infer<typeof createTradeOfferSchema>;
export type TradeOfferDecision = "accept" | "reject" | "withdraw";
