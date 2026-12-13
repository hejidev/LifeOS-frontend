import { prisma } from "../config/prisma";
import type { Prisma } from "@prisma/client";
import { AppError } from "../lib/errors";
import { applyCredit } from "./credit.service";

const num = (value: unknown) => (value == null ? 0 : Number(value));
const round = (value: number) => Math.round(value * 100) / 100;

export interface ReturnLine {
  itemId: string;
  quantity: number;
}

export interface ReturnActor {
  type: "OWNER" | "STAFF";
  id: string | null;
  name: string;
}

interface SaleForReturn {
  subtotal: unknown;
  total: unknown;
  refundedTotal: unknown;
  items: { id: string; name: string; productId: string | null; quantity: number; returned: number; lineTotal: unknown }[];
}

export function computeReturn(sale: SaleForReturn, lines: ReturnLine[]) {
  const merged = new Map<string, number>();
  for (const line of lines) merged.set(line.itemId, (merged.get(line.itemId) ?? 0) + line.quantity);
  if (merged.size === 0) throw new AppError("Choose at least one item to return.", 400);

  const byId = new Map(sale.items.map((item) => [item.id, item]));
  const picked: { item: SaleForReturn["items"][number]; quantity: number }[] = [];
  let gross = 0;

  for (const [itemId, quantity] of merged) {
    const item = byId.get(itemId);
    if (!item) throw new AppError("One of those items isn't on this sale.", 400);
    const left = item.quantity - item.returned;
    if (quantity > left) throw new AppError(left <= 0 ? `${item.name} was already returned.` : `Only ${left} of ${item.name} can still be returned.`, 400);
    gross += (num(item.lineTotal) / item.quantity) * quantity;
    picked.push({ item, quantity });
  }

  const subtotal = num(sale.subtotal);
  const total = num(sale.total);
  const ratio = subtotal > 0 ? total / subtotal : 1;
  const remaining = round(total - num(sale.refundedTotal));
  const completes = sale.items.every((item) => item.returned + (merged.get(item.id) ?? 0) >= item.quantity);
  const amount = completes ? remaining : Math.min(round(gross * ratio), remaining);

  return { picked, amount, completes };
}

function shareOf(points: number, refundedBefore: number, refundedAfter: number, total: number, completes: boolean) {
  if (points <= 0 || total <= 0) return 0;
  const before = Math.floor((points * refundedBefore) / total);
  const after = completes ? points : Math.floor((points * refundedAfter) / total);
  return Math.max(0, after - before);
}

export async function processReturn(
  userId: string,
  saleId: string,
  lines: ReturnLine[],
  options: { restock: boolean; refundTo?: "ORIGINAL" | "CREDIT"; actor: ReturnActor }
) {
  const profile = await prisma.bizProfile.findUnique({ where: { userId }, select: { id: true } });
  if (!profile) throw new AppError("Merchant profile not found", 404);
  const toCredit = options.refundTo === "CREDIT";

  return prisma.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT id FROM "BizSale" WHERE id = ${saleId} FOR UPDATE`;

      const sale = await tx.bizSale.findFirst({ where: { id: saleId, userId }, include: { items: true } });
      if (!sale) throw new AppError("Sale not found", 404);
      if (sale.status === "PENDING") throw new AppError("This sale is unpaid. Collect the balance first, or cancel it.", 409);
      if (sale.status !== "PAID") throw new AppError(`This sale is already ${sale.status.toLowerCase()}.`, 409);
      if (toCredit && !sale.customerId) throw new AppError("Store credit needs a customer on the sale. Refund to the original payment instead.", 400);

      const plan = computeReturn(sale, lines);
      const total = num(sale.total);
      const before = num(sale.refundedTotal);
      const after = round(before + plan.amount);

      for (const { item, quantity } of plan.picked) {
        await tx.bizSaleItem.update({ where: { id: item.id }, data: { returned: { increment: quantity } } });

        if (options.restock && item.productId && sale.storeId) {
          const key = { storeId_productId: { storeId: sale.storeId, productId: item.productId } };
          const product = await tx.bizProduct.findUnique({ where: { id: item.productId }, select: { lowStockAt: true } });
          const inventory = await tx.storeInventory.upsert({
            where: key,
            update: { stock: { increment: quantity } },
            create: { storeId: sale.storeId, productId: item.productId, stock: quantity, lowStockAt: product?.lowStockAt ?? 3 },
          });
          await tx.stockMovement.create({
            data: {
              bizProfileId: profile.id,
              storeId: sale.storeId,
              productId: item.productId,
              delta: quantity,
              stockAfter: inventory.stock,
              reason: "CUSTOMER_RETURN",
              note: `Return on ${sale.receiptNumber}`,
              actorType: options.actor.type,
              actorId: options.actor.id ?? userId,
              actorName: options.actor.name,
            },
          });
        }
      }

      let creditBack = 0;

      if (plan.amount > 0) {
        const payments = await tx.salePayment.findMany({ where: { saleId } });
        const net = new Map<string, number>();
        for (const payment of payments) net.set(payment.method, round((net.get(payment.method) ?? 0) + num(payment.amount)));

        const hasPositive = [...net.values()].some((value) => value > 0);
        let skip = 0;
        if (hasPositive) {
          for (const value of net.values()) if (value < 0) skip += -value;
        } else {
          net.set(sale.paymentMethod, round(total - before));
        }

        const methods: [string, number][] = [];
        for (const [method, value] of [...net].filter(([, amount]) => amount > 0).sort((a, b) => b[1] - a[1])) {
          const usable = Math.max(0, round(value - skip));
          skip = Math.max(0, round(skip - value));
          if (usable > 0) methods.push([method, usable]);
        }
        if (methods.length === 0) methods.push([sale.paymentMethod, plan.amount]);

        const writeLine = (method: string, amount: number) =>
          tx.salePayment.create({
            data: {
              bizProfileId: profile.id,
              storeId: sale.storeId,
              saleId,
              amount: -amount,
              method,
              kind: "REFUND",
              actorType: options.actor.type,
              actorId: options.actor.id,
              actorName: options.actor.name,
            },
          });

        let left = plan.amount;
        for (const [method, available] of methods) {
          if (left <= 0) break;
          const take = round(Math.min(available, left));
          if (take <= 0) continue;
          const credit = toCredit || method === "STORE_CREDIT";
          await writeLine(credit ? "STORE_CREDIT" : method, take);
          if (credit) creditBack = round(creditBack + take);
          left = round(left - take);
        }
        if (left > 0) {
          const credit = toCredit || methods[0][0] === "STORE_CREDIT";
          await writeLine(credit ? "STORE_CREDIT" : methods[0][0], left);
          if (credit) creditBack = round(creditBack + left);
        }

        if (creditBack > 0) {
          if (!sale.customerId) throw new AppError("This sale has no customer to credit.", 400);
          await applyCredit(tx as Prisma.TransactionClient, {
            userId,
            customerId: sale.customerId,
            storeId: sale.storeId,
            kind: "ISSUE",
            amount: creditBack,
            saleId,
            reason: `Refund on ${sale.receiptNumber}`,
            actor: options.actor,
          });
        }
      }

      if (sale.customerId) {
        const takeBack = shareOf(sale.pointsEarned, before, after, total, plan.completes);
        const giveBack = shareOf(sale.pointsRedeemed, before, after, total, plan.completes);
        if (takeBack !== 0 || giveBack !== 0) {
          const customer = await tx.bizCustomer.findUnique({ where: { id: sale.customerId }, select: { loyaltyPoints: true } });
          if (customer) {
            await tx.bizCustomer.update({ where: { id: sale.customerId }, data: { loyaltyPoints: Math.max(0, customer.loyaltyPoints - takeBack + giveBack) } });
          }
        }
      }

      await tx.bizSale.update({ where: { id: saleId }, data: { refundedTotal: after, ...(plan.completes ? { status: "REFUNDED" } : {}) } });

      return { amount: plan.amount, completes: plan.completes, restocked: options.restock, creditIssued: creditBack, receiptNumber: sale.receiptNumber };
    },
    { timeout: 30_000, maxWait: 10_000 }
  );
}