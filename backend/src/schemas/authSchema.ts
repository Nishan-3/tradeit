import { z } from "zod";

export const registerSchema = z.object({
  email: z.email(),
  name: z.string().trim().min(2).max(100),
  password: z.string().min(8).max(128)
});


export const loginSchema = z.object({
  email: z.email(),
  password: z.string().min(1)
});