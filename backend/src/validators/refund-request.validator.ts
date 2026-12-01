import { z } from "zod";

export const requestRefundSchema = z.object({
  body: z.object({
    saleId: z.string().uuid(),
    reason: z.string().trim().min(3).max(200),
  }),
});

export const declineRefundSchema = z.object({
  body: z.object({ note: z.string().trim().max(200).optional() }),
});