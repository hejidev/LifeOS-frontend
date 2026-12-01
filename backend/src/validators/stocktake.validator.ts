import { z } from "zod";

export const createStocktakeSchema = z.object({
  body: z.object({
    name: z.string().trim().max(80).optional(),
    category: z.string().trim().max(64).optional(),
    storeId: z.string().uuid().optional(),
  }),
});

export const saveCountsSchema = z.object({
  body: z.object({
    counts: z.array(z.object({ productId: z.string().uuid(), counted: z.number().int().min(0).max(1_000_000).nullable() })).min(1).max(500),
  }),
});