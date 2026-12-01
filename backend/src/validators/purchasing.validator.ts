import { z } from "zod";

const money = z.number().finite().min(0).max(1_000_000_000);

export const supplierSchema = z.object({
  body: z.object({
    name: z.string().trim().min(1).max(120),
    phone: z.string().trim().max(32).optional(),
    email: z.string().trim().email().max(160).optional().or(z.literal("")),
    notes: z.string().trim().max(500).optional(),
  }),
});

export const updateSupplierSchema = z.object({
  body: z.object({
    name: z.string().trim().min(1).max(120).optional(),
    phone: z.string().trim().max(32).nullable().optional(),
    email: z.string().trim().email().max(160).nullable().optional().or(z.literal("")),
    notes: z.string().trim().max(500).nullable().optional(),
    active: z.boolean().optional(),
  }),
});

export const createOrderSchema = z.object({
  body: z.object({
    supplierId: z.string().uuid().optional(),
    storeId: z.string().uuid().optional(),
    note: z.string().trim().max(300).optional(),
    place: z.boolean().default(false),
    items: z
      .array(
        z.object({
          productId: z.string().uuid(),
          quantity: z.number().int().min(1).max(100000),
          unitCost: money,
        })
      )
      .min(1)
      .max(200),
  }),
});

export const receiveOrderSchema = z.object({
  body: z.object({
    lines: z.array(z.object({ itemId: z.string().uuid(), quantity: z.number().int().min(0).max(100000) })).min(1).max(200),
    updateCost: z.boolean().default(true),
    recordExpense: z.boolean().default(false),
  }),
});