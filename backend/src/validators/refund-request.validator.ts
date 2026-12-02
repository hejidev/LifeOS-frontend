import { z } from "zod";
import { returnLines } from "./sale-return.validator";

export const requestRefundSchema = z.object({
  body: z.object({
    saleId: z.string().uuid(),
    reason: z.string().trim().min(3).max(200),
    items: returnLines.optional(),
    restock: z.boolean().default(true),
  }),
});

export const declineRefundSchema = z.object({
  body: z.object({ note: z.string().trim().max(200).optional() }),
});