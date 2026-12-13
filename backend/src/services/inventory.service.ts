import { prisma } from "../config/prisma";
import { AppError } from "../lib/errors";
import { allocateRemaining, day, daysLeft, parseDay } from "../lib/expiry-math";
import { runExpiryAlerts } from "./expiry.service";
import * as storeService from "./store.service";

async function profileOf(userId: string) {
  const profile = await prisma.bizProfile.findUnique({ where: { userId }, select: { id: true } });
  if (!profile) throw new AppError("Merchant profile not found", 404);
  return profile;
}

export async function listExpiry(userId: string, storeId?: string) {
  const profile = await profileOf(userId);
  const scope = storeId ? await storeService.resolveStoreId(userId, storeId) : undefined;

  const batches = await prisma.productBatch.findMany({
    where: { bizProfileId: profile.id, product: { active: true }, ...(scope ? { storeId: scope } : {}) },
    include: { product: { select: { name: true } } },
  });
  const stocks = await prisma.storeInventory.findMany({
    where: { productId: { in: [...new Set(batches.map((batch) => batch.productId))] }, ...(scope ? { storeId: scope } : {}) },
    select: { productId: true, storeId: true, stock: true },
  });
  const stockOf = new Map(stocks.map((row) => [`${row.storeId}:${row.productId}`, row.stock]));

  const groups = new Map<string, typeof batches>();
  for (const batch of batches) {
    const key = `${batch.storeId}:${batch.productId}`;
    groups.set(key, [...(groups.get(key) ?? []), batch]);
  }

  const rows: {
    batchId: string; productId: string; productName: string; storeId: string; code: string | null;
    quantity: number; remaining: number; manufacturedAt: string | null; expiresAt: string; daysLeft: number;
  }[] = [];

  for (const [key, group] of groups) {
    const remaining = allocateRemaining(group, stockOf.get(key) ?? 0);
    for (const batch of group) {
      const left = remaining.get(batch.id) ?? 0;
      if (!batch.expiresAt || left <= 0) continue;
      rows.push({
        batchId: batch.id,
        productId: batch.productId,
        productName: batch.product.name,
        storeId: batch.storeId,
        code: batch.code,
        quantity: batch.quantity,
        remaining: left,
        manufacturedAt: day(batch.manufacturedAt),
        expiresAt: day(batch.expiresAt)!,
        daysLeft: daysLeft(batch.expiresAt),
      });
    }
  }
  rows.sort((a, b) => a.daysLeft - b.daysLeft);

  const bucket = (test: (days: number) => boolean) => {
    const hit = rows.filter((row) => test(row.daysLeft));
    return { batches: hit.length, units: hit.reduce((sum, row) => sum + row.remaining, 0) };
  };

  return {
    batches: rows,
    summary: { expired: bucket((d) => d < 0), d7: bucket((d) => d >= 0 && d <= 7), d30: bucket((d) => d >= 0 && d <= 30), d60: bucket((d) => d >= 0 && d <= 60) },
  };
}

export async function listBatches(userId: string, productId: string, storeId?: string) {
  const profile = await profileOf(userId);
  const scope = await storeService.resolveStoreId(userId, storeId);

  const [batches, inventory] = await Promise.all([
    prisma.productBatch.findMany({ where: { bizProfileId: profile.id, productId, storeId: scope }, orderBy: [{ expiresAt: "asc" }, { createdAt: "desc" }] }),
    prisma.storeInventory.findUnique({ where: { storeId_productId: { storeId: scope, productId } }, select: { stock: true } }),
  ]);
  const remaining = allocateRemaining(batches, inventory?.stock ?? 0);

  return batches.map((batch) => ({
    id: batch.id,
    code: batch.code,
    quantity: batch.quantity,
    remaining: remaining.get(batch.id) ?? 0,
    manufacturedAt: day(batch.manufacturedAt),
    expiresAt: day(batch.expiresAt),
    daysLeft: batch.expiresAt ? daysLeft(batch.expiresAt) : null,
    createdAt: batch.createdAt.toISOString(),
  }));
}

export async function receiveBatch(
  userId: string,
  input: { productId: string; storeId?: string; quantity: number; manufacturedAt?: string; expiresAt?: string; code?: string; receive: boolean; note?: string },
  actorName: string
) {
  const profile = await profileOf(userId);
  const storeId = await storeService.resolveStoreId(userId, input.storeId);
  const product = await prisma.bizProduct.findFirst({ where: { id: input.productId, userId }, select: { id: true, lowStockAt: true } });
  if (!product) throw new AppError("Product not found", 404);

  const batch = await prisma.$transaction(async (tx) => {
    if (input.receive) {
      const inventory = await tx.storeInventory.upsert({
        where: { storeId_productId: { storeId, productId: product.id } },
        update: { stock: { increment: input.quantity } },
        create: { storeId, productId: product.id, stock: input.quantity, lowStockAt: product.lowStockAt },
      });
      await tx.stockMovement.create({
        data: {
          bizProfileId: profile.id,
          storeId,
          productId: product.id,
          delta: input.quantity,
          stockAfter: inventory.stock,
          reason: "RECEIVED",
          note: input.note || `Batch${input.code ? ` ${input.code}` : ""}${input.expiresAt ? `, expires ${input.expiresAt}` : ""}`,
          actorType: "OWNER",
          actorId: userId,
          actorName,
        },
      });
    }
    return tx.productBatch.create({
      data: {
        bizProfileId: profile.id,
        storeId,
        productId: product.id,
        code: input.code || null,
        quantity: input.quantity,
        manufacturedAt: input.manufacturedAt ? parseDay(input.manufacturedAt) : null,
        expiresAt: input.expiresAt ? parseDay(input.expiresAt) : null,
      },
    });
  });

  if (batch.expiresAt) void runExpiryAlerts(userId).catch(() => {});
  return { id: batch.id };
}

export async function updateBatch(userId: string, id: string, data: { manufacturedAt?: string | null; expiresAt?: string | null; code?: string | null }) {
  const profile = await profileOf(userId);
  const existing = await prisma.productBatch.findFirst({ where: { id, bizProfileId: profile.id } });
  if (!existing) throw new AppError("Batch not found", 404);

  const nextMfg = data.manufacturedAt === undefined ? existing.manufacturedAt : data.manufacturedAt ? parseDay(data.manufacturedAt) : null;
  const nextExp = data.expiresAt === undefined ? existing.expiresAt : data.expiresAt ? parseDay(data.expiresAt) : null;
  if (nextMfg && nextExp && nextExp < nextMfg) throw new AppError("The expiry date is before the manufacturing date.", 400);

  await prisma.productBatch.update({
    where: { id },
    data: {
      manufacturedAt: nextMfg,
      expiresAt: nextExp,
      ...(data.code !== undefined ? { code: data.code || null } : {}),
      ...(data.expiresAt !== undefined ? { lastAlertDays: null } : {}),
    },
  });
  if (nextExp) void runExpiryAlerts(userId).catch(() => {});
  return { ok: true };
}

export async function deleteBatch(userId: string, id: string) {
  const profile = await profileOf(userId);
  const removed = await prisma.productBatch.deleteMany({ where: { id, bizProfileId: profile.id } });
  if (removed.count === 0) throw new AppError("Batch not found", 404);
  return { ok: true };
}