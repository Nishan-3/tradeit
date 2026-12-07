import { z } from "zod";

export const profileIdSchema = z.uuid();

export const updateProfileSchema = z.strictObject({
  displayName: z.string().trim().min(2, "Enter at least 2 characters.").max(100, "Use 100 characters or fewer.")
    .refine((value) => !/[\x00-\x1f\x7f]/.test(value), "Use a single line for your display name.").optional(),
  bio: z.union([z.string().trim().max(500, "Use 500 characters or fewer.").refine(
    (value) => !value.includes("\0"), "Remove unsupported characters from your bio."
  ), z.null()]).optional()
}).refine((data) => data.displayName !== undefined || data.bio !== undefined, "Provide a display name or bio.");

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
