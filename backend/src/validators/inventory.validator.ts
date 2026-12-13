import { z } from "zod";

const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date like 2026-12-31")
  .refine((value) => !Number.isNaN(Date.parse(`${value}T00:00:00Z`)) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value, "That date doesn't exist");

const ordered = (body: { manufacturedAt?: string | null; expiresAt?: string | null }) => !body.manufacturedAt || !body.expiresAt || body.expiresAt >= body.manufacturedAt;

export const receiveBatchSchema = z.object({
  body: z
    .object({
      productId: z.string().uuid(),
      storeId: z.string().uuid().optional(),
      quantity: z.number().int().min(1).max(1_000_000),
      manufacturedAt: day.optional(),
      expiresAt: day.optional(),
      code: z.string().trim().max(40).optional(),
      receive: z.boolean().default(true),
      note: z.string().trim().max(200).optional(),
    })
    .refine(ordered, "The expiry date is before the manufacturing date"),
});

export const updateBatchSchema = z.object({
  body: z
    .object({
      manufacturedAt: day.nullable().optional(),
      expiresAt: day.nullable().optional(),
      code: z.string().trim().max(40).nullable().optional(),
    })
    .refine(ordered, "The expiry date is before the manufacturing date"),
});