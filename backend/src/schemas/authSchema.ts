import { z } from "zod";

export const registerSchema = z.object({
  email: z.email().max(255),
  betaInvite: z.string().max(128).optional(),
  name: z.string().trim().min(2).max(100),
  password: z.string().min(8).max(128)
});


export const loginSchema = z.object({
  email: z.email().max(255),
  password: z.string().min(1).max(128)
});