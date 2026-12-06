import { z } from "zod";

export const purchaseExchangeIdSchema = z.uuid();

export const handoffCodeAlphabet = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const handoffCodePattern = new RegExp(`^[${handoffCodeAlphabet}]{12}$`);

export const confirmPurchaseHandoffSchema = z.strictObject({
  code: z.string().max(32)
    .transform((code) => code.toUpperCase().replace(/[ -]/g, ""))
    .pipe(z.string().regex(handoffCodePattern)),
  handoffConfirmed: z.literal(true)
});
