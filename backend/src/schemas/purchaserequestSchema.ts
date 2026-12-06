import { z } from "zod";

export const purchaseRequestIdSchema = z.uuid();

export const createPurchaseRequestSchema = z.object({
  listingId: z.uuid(),
  offeredPrice: z.number().min(0).max(9_999_999_999.99).refine(
    (price) => /^\d+(\.\d{1,2})?$/.test(String(price)),
    "Offered price must have at most two decimal places"
  )
});

export type CreatePurchaseRequestInput =
  z.infer<typeof createPurchaseRequestSchema>;
