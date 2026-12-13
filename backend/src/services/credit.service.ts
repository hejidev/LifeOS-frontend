import type { Prisma } from "@prisma/client";
import { prisma } from "../config/prisma";
import { AppError } from "../lib/errors";

const num = (value: unknown) => (value == null ? 0 : Number(value));
const round = (value: number) => Math.round(value * 100) / 100;

export interface CreditActor {
  type: "OWNER" | "STAFF";
  id: string | null;
  name: string;
}

type Kind = "ISSUE" | "SPEND" | "ADJUSTMENT" | "REVERSAL";

export async function applyCredit(
  tx: Prisma.TransactionClient,
  input: { userId: string; customerId: string; storeId?: string | null; kind: Kind; amount: number; saleId?: string | null; reason?: string | null; actor: CreditActor }
) {
  const profile = await tx.bizProfile.findUnique({ where: { userId: input.userId }, select: { id: true } });
  if (!profile) throw new AppError("Merchant profile not found", 404);

  await tx.$queryRaw`SELECT id FROM "BizCustomer" WHERE id = ${input.customerId} FOR UPDATE`;
  const customer = await tx.bizCustomer.findFirst({ where: { id: input.customerId, userId: input.userId }, select: { creditBalance: true } });
  if (!customer) throw new AppError("Customer not found", 404);

  const next = round(num(customer.creditBalance) + input.amount);
  if (next < 0) throw new AppError(`Not enough store credit. Available: ${num(customer.creditBalance).toLocaleString()}.`, 409);

  await tx.bizCustomer.update({ where: { id: input.customerId }, data: { creditBalance: next } });
  return tx.creditEntry.create({
    data: {
      bizProfileId: profile.id,
      customerId: input.customerId,
      storeId: input.storeId ?? null,
      kind: input.kind,
      amount: round(input.amount),
      balanceAfter: next,
      saleId: input.saleId ?? null,
      reason: input.reason ?? null,
      actorType: input.actor.type,
      actorId: input.actor.id,
      actorName: input.actor.name,
    },
  });
}

export async function spendOnSaleTx(
  tx: Prisma.TransactionClient,
  input: { userId: string; customerId: string; storeId?: string | null; saleId: string; receipt: string; amount: number; staffId?: string | null }
) {
  let actor: CreditActor = { type: "OWNER", id: input.userId, name: "Owner" };
  if (input.staffId) {
    const staff = await tx.bizStaff.findUnique({ where: { id: input.staffId }, select: { name: true } });
    actor = { type: "STAFF", id: input.staffId, name: staff?.name ?? "Staff" };
  }
  return applyCredit(tx, {
    userId: input.userId,
    customerId: input.customerId,
    storeId: input.storeId,
    kind: "SPEND",
    amount: -input.amount,
    saleId: input.saleId,
    reason: `Payment for ${input.receipt}`,
    actor,
  });
}

export async function returnSaleToCredit(userId: string, input: { saleId: string; customerId: string; storeId?: string | null; amount: number; receipt: string }) {
  const done = await prisma.creditEntry.findFirst({ where: { saleId: input.saleId, kind: "ISSUE" }, select: { id: true } });
  if (done || input.amount <= 0) return;
  await prisma.$transaction((tx) =>
    applyCredit(tx as Prisma.TransactionClient, {
      userId,
      customerId: input.customerId,
      storeId: input.storeId,
      kind: "ISSUE",
      amount: input.amount,
      saleId: input.saleId,
      reason: `Sale ${input.receipt} reversed`,
      actor: { type: "OWNER", id: userId, name: "Owner" },
    })
  );
}

const serializeEntry = (row: { id: string; kind: string; amount: unknown; balanceAfter: unknown; reason: string | null; saleId: string | null; actorName: string; createdAt: Date }) => ({
  id: row.id,
  kind: row.kind,
  amount: num(row.amount),
  balanceAfter: num(row.balanceAfter),
  reason: row.reason,
  saleId: row.saleId,
  actorName: row.actorName,
  createdAt: row.createdAt.toISOString(),
});

async function ownedCustomer(userId: string, customerId: string) {
  const customer = await prisma.bizCustomer.findFirst({ where: { id: customerId, userId }, select: { id: true, creditBalance: true } });
  if (!customer) throw new AppError("Customer not found", 404);
  return customer;
}

export async function getCustomerCredit(userId: string, customerId: string) {
  const customer = await ownedCustomer(userId, customerId);
  const [entries, issued, spent] = await Promise.all([
    prisma.creditEntry.findMany({ where: { customerId }, orderBy: { createdAt: "desc" }, take: 100 }),
    prisma.creditEntry.aggregate({ where: { customerId, amount: { gt: 0 } }, _sum: { amount: true } }),
    prisma.creditEntry.aggregate({ where: { customerId, amount: { lt: 0 } }, _sum: { amount: true } }),
  ]);
  return {
    balance: num(customer.creditBalance),
    lifetimeIssued: num(issued._sum.amount),
    lifetimeSpent: Math.abs(num(spent._sum.amount)),
    entries: entries.map(serializeEntry),
  };
}

export async function adjustCredit(userId: string, customerId: string, amount: number, reason: string, ownerName: string) {
  await ownedCustomer(userId, customerId);
  await prisma.$transaction((tx) =>
    applyCredit(tx as Prisma.TransactionClient, { userId, customerId, kind: "ADJUSTMENT", amount, reason, actor: { type: "OWNER", id: userId, name: ownerName } })
  );
  return getCustomerCredit(userId, customerId);
}

export async function getSummary(userId: string) {
  const total = await prisma.bizCustomer.aggregate({ where: { userId, creditBalance: { gt: 0 } }, _sum: { creditBalance: true }, _count: { _all: true } });
  return { outstanding: num(total._sum.creditBalance), customers: total._count._all };
}