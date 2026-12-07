import { z } from "zod";

export const conversationIdSchema = z.uuid();
export const startConversationSchema = z.strictObject({ listingId: z.uuid() });
export const sendMessageSchema = z.strictObject({
  body: z.string().trim().min(1).max(2000).refine((body) => !body.includes("\0"))
});

const limit = z.string().regex(/^[1-9]\d?$/).transform(Number).pipe(z.number().max(50)).default(30);
const cursor = z.string().regex(/^[1-9]\d{0,18}$/).refine((value) => BigInt(value) <= 9223372036854775807n);
export const messagePageSchema = z.strictObject({
  before: cursor.optional(),
  after: cursor.optional(),
  limit
}).refine(({ before, after }) => !before || !after, "Use one cursor at a time.");

export const inboxSchema = z.strictObject({
  page: z.string().regex(/^[1-9]\d{0,4}$/).transform(Number).pipe(z.number().max(10_000)).default(1),
  limit
});
