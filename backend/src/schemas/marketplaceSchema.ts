import { z } from "zod";

const price = z.string().regex(/^\d{1,10}(\.\d{1,2})?$/, "Use a nonnegative price with up to two decimal places.");
function positiveInteger(max: number) {
  return z.string().regex(/^[1-9]\d{0,4}$/).transform(Number).pipe(z.number().int().max(max));
}

export const marketplaceQuerySchema = z.strictObject({
  q: z.string().max(120).trim().refine((value) => !/[\x00-\x1f\x7f]/.test(value)).default(""),
  type: z.enum(["ALL", "SELL", "TRADE", "BOTH"]).default("ALL"),
  minPrice: price.optional(),
  maxPrice: price.optional(),
  sort: z.enum(["newest", "oldest", "priceAsc", "priceDesc"]).default("newest"),
  page: positiveInteger(10_000).default(1),
  pageSize: positiveInteger(50).default(20)
}).refine(
  ({ minPrice, maxPrice }) => minPrice === undefined || maxPrice === undefined || Number(minPrice) <= Number(maxPrice),
  { path: ["maxPrice"], message: "Maximum price must be at least the minimum price." }
);

export type MarketplaceQuery = z.infer<typeof marketplaceQuerySchema>;
