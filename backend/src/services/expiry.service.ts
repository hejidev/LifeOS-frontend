import { prisma } from "../config/prisma";
import { allocateRemaining, daysLeft, utcToday } from "../lib/expiry-math";
import { createNotification } from "./notification.service";

const STEPS = [0, 7, 14, 21, 30, 60];
const LABEL: Record<number, string> = { 7: "1 week", 14: "2 weeks", 21: "3 weeks", 30: "1 month", 60: "2 months" };
const DAY = 86_400_000;

interface Due {
  id: string;
  name: string;
  units: number;
  days: number;
  expiresAt: Date;
}

const short = (date: Date) => date.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

export async function runExpiryAlerts(userId?: string) {
  const today = utcToday().getTime();
  const candidates = await prisma.productBatch.findMany({
    where: {
      expiresAt: { gte: new Date(today - 30 * DAY), lte: new Date(today + 61 * DAY) },
      product: { active: true, ...(userId ? { userId } : {}) },
    },
    include: { product: { select: { name: true, userId: true } } },
    take: 5000,
  });
  if (candidates.length === 0) return { users: 0, batches: 0 };

  const productIds = [...new Set(candidates.map((batch) => batch.productId))];
  const storeIds = [...new Set(candidates.map((batch) => batch.storeId))];
  const [siblings, stocks] = await Promise.all([
    prisma.productBatch.findMany({
      where: { productId: { in: productIds }, storeId: { in: storeIds } },
      select: { id: true, productId: true, storeId: true, quantity: true, expiresAt: true, createdAt: true },
    }),
    prisma.storeInventory.findMany({ where: { productId: { in: productIds }, storeId: { in: storeIds } }, select: { productId: true, storeId: true, stock: true } }),
  ]);

  const stockOf = new Map(stocks.map((row) => [`${row.storeId}:${row.productId}`, row.stock]));
  const groups = new Map<string, typeof siblings>();
  for (const batch of siblings) {
    const key = `${batch.storeId}:${batch.productId}`;
    groups.set(key, [...(groups.get(key) ?? []), batch]);
  }
  const remainingCache = new Map<string, Map<string, number>>();
  const remainingOf = (storeId: string, productId: string, batchId: string) => {
    const key = `${storeId}:${productId}`;
    if (!remainingCache.has(key)) remainingCache.set(key, allocateRemaining(groups.get(key) ?? [], stockOf.get(key) ?? 0));
    return remainingCache.get(key)!.get(batchId) ?? 0;
  };

  const byUser = new Map<string, Map<number, Due[]>>();
  for (const batch of candidates) {
    if (!batch.expiresAt) continue;
    const days = daysLeft(batch.expiresAt);
    const level = days < 0 ? -1 : STEPS.find((step) => days <= step);
    if (level === undefined) continue;
    if (batch.lastAlertDays !== null && level >= batch.lastAlertDays) continue;
    const units = remainingOf(batch.storeId, batch.productId, batch.id);
    if (units <= 0) continue;

    const levels = byUser.get(batch.product.userId) ?? new Map<number, Due[]>();
    levels.set(level, [...(levels.get(level) ?? []), { id: batch.id, name: batch.product.name, units, days, expiresAt: batch.expiresAt }]);
    byUser.set(batch.product.userId, levels);
  }

  let sent = 0;
  for (const [owner, levels] of byUser) {
    for (const [level, items] of levels) {
      items.sort((a, b) => a.days - b.days);
      const names = items.slice(0, 3).map((item) => `${item.name} (${item.units} unit${item.units === 1 ? "" : "s"}, ${short(item.expiresAt)})`).join(", ");
      const more = items.length > 3 ? ` and ${items.length - 3} more` : "";
      const count = `${items.length} product batch${items.length === 1 ? "" : "es"}`;
      const title = level === -1 ? `Expired stock: ${count}` : level === 0 ? `Expiring today: ${count}` : `Expiring within ${LABEL[level]}: ${count}`;

      try {
        await createNotification(owner, {
          type: level <= 14 ? "ALERT" : "INFO",
          title,
          message: `${names}${more}. Sell, discount or remove them before the date.`,
          actionUrl: "/merchant/products?filter=expiring",
        });
        await prisma.productBatch.updateMany({ where: { id: { in: items.map((item) => item.id) } }, data: { lastAlertDays: level } });
        sent += items.length;
      } catch (err) {
        console.error("[expiry] notification failed", err);
      }
    }
  }
  return { users: byUser.size, batches: sent };
}