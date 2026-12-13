import { z } from "zod";

export const adjustCreditSchema = z.object({
  body: z.object({
    amount: z.number().finite().refine((value) => value !== 0, "The amount can't be zero").refine((value) => Math.abs(value) <= 100_000_000, "That amount is too large"),
    reason: z.string().trim().min(3).max(200),
  }),
});

export const payWithCreditSchema = z.object({
  body: z.object({ amount: z.number().finite().positive().max(1_000_000_000).optional() }),
});