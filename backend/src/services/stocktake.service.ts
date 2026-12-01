import { prisma } from "../config/prisma";
import { AppError } from "../lib/errors";
import * as storeService from "./store.service";

const num = (value: unknown) => (value == null ? 0 : Number(value));
const round = (value: number) => Math.round(value * 100) / 100;

async function profileOf(userId: string) {
  const profile = await prisma.bizProfile.findUnique({ where: { userId }, select: { id: true } });
  if (!profile) throw new AppError("Merchant profile not found", 404);
  return profile;
}

function summarize(items: { expected: number; counted: number | null; cost: unknown }[]) {
  let counted = 0;
  let shortageUnits = 0;
  let shortageValue = 0;
  let surplusUnits = 0;
  let surplusValue = 0;
  let mismatches = 0;

  for (const item of items) {
    if (item.counted === null) continue;
    counted += 1;
    const delta = item.counted - item.expected;
    if (delta === 0) continue;
    mismatches += 1;
    const value = Math.abs(delta) * num(item.cost);
    if (delta < 0) {
      shortageUnits += -delta;
      shortageValue += value;
    } else {
      surplusUnits += delta;
      surplusValue += value;
    }
  }

  return {
    total: items.length,
    counted,
    mismatches,
    shortageUnits,
    shortageValue: round(shortageValue),
    surplusUnits,
    surplusValue: round(surplusValue),
  };
}

export async function listStocktakes(userId: string, storeId?: string) {
  const profile = await profileOf(userId);
  const rows = await prisma.stocktake.findMany({
    where: { bizProfileId: profile.id, ...(storeId ? { storeId } : {}) },
    include: { _count: { select: { items: true } } },
    orderBy: { createdAt: "desc" },
    take: 30,
  });

  const counted = await prisma.stocktakeItem.groupBy({
    by: ["stocktakeId"],
    where: { stocktakeId: { in: rows.map((row) => row.id) }, counted: { not: null } },
    _count: { _all: true },
  });
  const countedBy = new Map(counted.map((row) => [row.stocktakeId, row._count._all]));

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    status: row.status,
    storeId: row.storeId,
    createdByName: row.createdByName,
    createdAt: row.createdAt.toISOString(),
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
    total: row._count.items,
    counted: countedBy.get(row.id) ?? 0,
  }));
}

export async function createStocktake(userId: string, input: { storeId?: string; name?: string; category?: string }, actorName: string) {
  const profile = await profileOf(userId);
  const storeId = await storeService.resolveStoreId(userId, input.storeId);

  const open = await prisma.stocktake.findFirst({ where: { bizProfileId: profile.id, storeId, status: "OPEN" }, select: { name: true } });
  if (open) throw new AppError(`"${open.name}" is still open at this location. Finish or cancel it first.`, 409);

  const products = await prisma.bizProduct.findMany({
    where: { userId, active: true, ...(input.category ? { category: input.category } : {}) },
    include: { storeInventory: { where: { storeId } } },
    orderBy: { name: "asc" },
    take: 3000,
  });
  if (products.length === 0) throw new AppError("There are no products to count.", 400);

  const created = await prisma.stocktake.create({
    data: {
      bizProfileId: profile.id,
      storeId,
      name: input.name || `Stock count ${new Date().toLocaleDateString("en-GB")}`,
      createdByName: actorName,
      items: {
        create: products.map((product) => ({
          productId: product.id,
          name: product.name,
          category: product.category,
          expected: product.storeInventory[0]?.stock ?? 0,
          cost: product.cost,
        })),
      },
    },
  });
  return getStocktake(userId, created.id);
}

export async function getStocktake(userId: string, id: string) {
  const profile = await profileOf(userId);
  const row = await prisma.stocktake.findFirst({ where: { id, bizProfileId: profile.id }, include: { items: { orderBy: { name: "asc" } } } });
  if (!row) throw new AppError("Stock count not found", 404);

  return {
    id: row.id,
    name: row.name,
    status: row.status,
    storeId: row.storeId,
    createdByName: row.createdByName,
    createdAt: row.createdAt.toISOString(),
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
    summary: summarize(row.items),
    items: row.items.map((item) => ({
      productId: item.productId,
      name: item.name,
      category: item.category,
      expected: item.expected,
      counted: item.counted,
      cost: item.cost == null ? null : num(item.cost),
    })),
  };
}

export async function saveCounts(userId: string, id: string, counts: { productId: string; counted: number | null }[]) {
  const profile = await profileOf(userId);
  const take = await prisma.stocktake.findFirst({ where: { id, bizProfileId: profile.id }, select: { status: true } });
  if (!take) throw new AppError("Stock count not found", 404);
  if (take.status !== "OPEN") throw new AppError("This stock count is already closed.", 409);

  await prisma.$transaction(counts.map((entry) => prisma.stocktakeItem.updateMany({ where: { stocktakeId: id, productId: entry.productId }, data: { counted: entry.counted } })));
  return { saved: counts.length };
}

export async function cancelStocktake(userId: string, id: string) {
  const profile = await profileOf(userId);
  const claimed = await prisma.stocktake.updateMany({ where: { id, bizProfileId: profile.id, status: "OPEN" }, data: { status: "CANCELLED" } });
  if (claimed.count === 0) throw new AppError("This stock count isn't open.", 409);
  return { ok: true };
}

export async function completeStocktake(userId: string, id: string, actorName: string) {
  const profile = await profileOf(userId);

  return prisma.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Stocktake" WHERE id = ${id} FOR UPDATE`;

      const take = await tx.stocktake.findFirst({ where: { id, bizProfileId: profile.id }, include: { items: true } });
      if (!take) throw new AppError("Stock count not found", 404);
      if (take.status !== "OPEN") throw new AppError("This stock count is already closed.", 409);

      const summary = summarize(take.items);
      if (summary.counted === 0) throw new AppError("Count at least one product first.", 400);

      for (const item of take.items) {
        if (item.counted === null) continue;
        const delta = item.counted - item.expected;
        if (delta === 0) continue;

        const key = { storeId_productId: { storeId: take.storeId, productId: item.productId } };
        let applied = delta;

        if (delta > 0) {
          await tx.storeInventory.upsert({
            where: key,
            update: { stock: { increment: delta } },
            create: { storeId: take.storeId, productId: item.productId, stock: delta, lowStockAt: 3 },
          });
        } else {
          const moved = await tx.storeInventory.updateMany({
            where: { storeId: take.storeId, productId: item.productId, stock: { gte: -delta } },
            data: { stock: { decrement: -delta } },
          });
          if (moved.count === 0) {
            const current = await tx.storeInventory.findUnique({ where: key });
            applied = -(current?.stock ?? 0);
            if (current && current.stock > 0) await tx.storeInventory.update({ where: key, data: { stock: 0 } });
          }
        }

        if (applied === 0) continue;
        const after = await tx.storeInventory.findUnique({ where: key });
        await tx.stockMovement.create({
          data: {
            bizProfileId: profile.id,
            storeId: take.storeId,
            productId: item.productId,
            delta: applied,
            stockAfter: after?.stock ?? 0,
            reason: "COUNT_CORRECTION",
            note: `Stock count: ${take.name}`,
            actorType: "OWNER",
            actorId: userId,
            actorName,
          },
        });
      }

      await tx.stocktake.update({ where: { id }, data: { status: "COMPLETED", completedAt: new Date() } });
      return summary;
    },
    { timeout: 60_000, maxWait: 10_000 }
  );
}