import { prisma } from "../config/prisma";
import { AppError } from "../lib/errors";
import * as businessService from "./business.service";
import { applyCredit } from "./credit.service";
import type { CreditActor } from "./credit.service";

const num = (value: unknown) => (value == null ? 0 : Number(value));
const round = (value: number) => Math.round(value * 100) / 100;

export async function payPendingWithCredit(userId: string, saleId: string, requested: number | undefined, actor: CreditActor) {
  const sale = await prisma.bizSale.findFirst({ where: { id: saleId, userId, status: "PENDING" } });
  if (!sale) throw new AppError("That sale isn't waiting for payment.", 404);
  if (!sale.customerId) throw new AppError("This sale has no customer, so there's no credit to use.", 400);

  const customer = await prisma.bizCustomer.findFirst({ where: { id: sale.customerId, userId }, select: { creditBalance: true } });
  const available = num(customer?.creditBalance);
  const due = round(num(sale.total) - num(sale.amountPaid));

  if (available <= 0) throw new AppError("This customer has no store credit.", 409);
  if (requested !== undefined && requested > due) throw new AppError("That's more than the balance owed.", 400);
  if (requested !== undefined && requested > available) throw new AppError("That's more than the customer's store credit.", 409);

  const amount = round(requested ?? Math.min(due, available));
  const base = { userId, customerId: sale.customerId, storeId: sale.storeId, saleId, actor };

  await prisma.$transaction((tx) => applyCredit(tx as unknown as Parameters<typeof applyCredit>[0], { ...base, kind: "SPEND", amount: -amount, reason: `Payment toward ${sale.receiptNumber}` }));

  try {
    await businessService.collectPayment(userId, saleId, { method: "STORE_CREDIT", amount, actor: { type: "OWNER", id: userId, name: actor.name } });
  } catch (err) {
    await prisma.$transaction((tx) => applyCredit(tx as unknown as Parameters<typeof applyCredit>[0], { ...base, kind: "REVERSAL", amount, reason: "Payment didn't go through, credit returned" }));
    throw err;
  }
  return { paid: amount };
}