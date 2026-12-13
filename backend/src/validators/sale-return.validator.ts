import { z } from "zod";

export const returnLines = z.array(z.object({ itemId: z.string().uuid(), quantity: z.number().int().min(1).max(100000) })).min(1).max(100);

export const returnSchema = z.object({
  body: z.object({
    saleId: z.string().uuid(),
    items: returnLines,
    restock: z.boolean().default(true),
    refundTo: z.enum(["ORIGINAL", "CREDIT"]).default("ORIGINAL"),
  }),
});

export const approveRefundSchema = z.object({
  body: z.object({ refundTo: z.enum(["ORIGINAL", "CREDIT"]).default("ORIGINAL") }),
});