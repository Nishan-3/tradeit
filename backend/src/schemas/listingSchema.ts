import { z } from "zod";

export const createListingSchema = z.object({
  title: z.string().trim().min(1).max(150).refine((text) => !text.includes("\0")),
  description: z.string().max(5000).refine((text) => !text.includes("\0")).optional(),
  price: z.number().min(0).max(9_999_999_999.99).nullable().optional(),
  listing_type: z.enum(["SELL", "TRADE", "BOTH"])
}).refine(
  (data) => data.listing_type === "TRADE" || data.price != null,
  {
    message: "Price is required for SELL and BOTH listings",
    path: ["price"]
  }
);


export const idSchema = z.uuid()


export type CreateListingInput = z.infer<
  typeof createListingSchema
>;

export const updateListingSchema = z
  .object({
    ...createListingSchema.shape,
    description: createListingSchema.shape.description.nullable(),
    price: createListingSchema.shape.price.nullable()
  })
  .partial()
  .refine(
    (data) => Object.keys(data).length > 0,
    { message: "At least one field is required" }
  );

export type UpdateListingInput = z.infer<typeof updateListingSchema>;
