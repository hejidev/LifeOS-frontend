import type { Prisma } from "@prisma/client";
import { prisma } from "../config/prisma";
import { AppError } from "../lib/errors";
import * as businessService from "./business.service";
import { createNotification } from "./notification.service";
import { sendPushToStaff } from "./push.service";
import { computeReturn, processReturn } from "./sale-return.service";
import type { ReturnLine } from "./sale-return.service";

const WINDOW_DAYS = 14;
const MAX_OPEN_PER_STAFF = 10;
const num = (value: unknown) => (value == null ? 0 : Number(value));

export interface StaffContext {
  staffId: string;
  bizProfileId: string;
  storeId: string;
  role: string;
}

interface RequestItem {
  itemId: string;
  name: string;
  quantity: number;
}

async function profileOf(bizProfileId: string) {
  const profile = await prisma.bizProfile.findUnique({ where: { id: bizProfileId }, select: { userId: true, currency: true } });
  if (!profile) throw new AppError("Store not found", 404);
  return profile;
}

function serialize(row: {
  id: string;
  saleId: string;
  receiptNumber: string;
  amount: unknown;
  reason: string;
  status: string;
  items: unknown;
  restock: boolean;
  requestedByName: string;
  decidedByName: string | null;
  decisionNote: string | null;
  createdAt: Date;
  decidedAt: Date | null;
}) {
  return {
    id: row.id,
    saleId: row.saleId,
    receiptNumber: row.receiptNumber,
    amount: num(row.amount),
    reason: row.reason,
    status: row.status,
    items: Array.isArray(row.items) ? (row.items as unknown as RequestItem[]) : null,
    restock: row.restock,
    requestedByName: row.requestedByName,
    decidedByName: row.decidedByName,
    decisionNote: row.decisionNote,
    createdAt: row.createdAt.toISOString(),
    decidedAt: row.decidedAt ? row.decidedAt.toISOString() : null,
  };
}

export async function listRecentSales(ctx: StaffContext, search?: string) {
  const profile = await profileOf(ctx.bizProfileId);
  const since = new Date(Date.now() - WINDOW_DAYS * 86_400_000);
  const term = search?.trim().slice(0, 40);

  const sales = await prisma.bizSale.findMany({
    where: {
      userId: profile.userId,
      storeId: ctx.storeId,
      status: "PAID",
      createdAt: { gte: since },
      ...(ctx.role === "MANAGER" ? {} : { staffId: ctx.staffId }),
      ...(term ? { receiptNumber: { contains: term, mode: "insensitive" as const } } : {}),
    },
    include: { items: { select: { id: true, name: true, quantity: true, returned: true, lineTotal: true } }, customer: { select: { name: true } } },
    orderBy: { createdAt: "desc" },
    take: 30,
  });

  const open = await prisma.refundRequest.findMany({ where: { saleId: { in: sales.map((sale) => sale.id) }, status: "PENDING" }, select: { saleId: true } });
  const requested = new Set(open.map((row) => row.saleId));

  return sales.map((sale) => ({
    id: sale.id,
    receiptNumber: sale.receiptNumber,
    subtotal: num(sale.subtotal),
    total: num(sale.total),
    refundedTotal: num(sale.refundedTotal),
    paymentMethod: sale.paymentMethod,
    customerName: sale.customer?.name ?? null,
    createdAt: sale.createdAt.toISOString(),
    summary: `${sale.items.slice(0, 2).map((item) => `${item.quantity} × ${item.name}`).join(", ")}${sale.items.length > 2 ? "..." : ""}`,
    items: sale.items.map((item) => ({ id: item.id, name: item.name, quantity: item.quantity, returned: item.returned, lineTotal: num(item.lineTotal) })),
    hasPendingRequest: requested.has(sale.id),
  }));
}

export async function createRequest(ctx: StaffContext, saleId: string, reason: string, lines: ReturnLine[] | undefined, restock: boolean) {
  const profile = await profileOf(ctx.bizProfileId);
  const staff = await prisma.bizStaff.findFirst({ where: { id: ctx.staffId, bizProfileId: ctx.bizProfileId }, select: { name: true, status: true } });
  if (!staff || staff.status !== "ACTIVE") throw new AppError("Your account is suspended", 403);

  const sale = await prisma.bizSale.findFirst({ where: { id: saleId, userId: profile.userId, storeId: ctx.storeId, status: "PAID" }, include: { items: true } });
  if (!sale) throw new AppError("That sale can't be refunded. It may already be refunded or belong to another location.", 404);
  if (ctx.role !== "MANAGER" && sale.staffId !== ctx.staffId) throw new AppError("You can only request refunds for sales you rang up.", 403);
  if (Date.now() - sale.createdAt.getTime() > WINDOW_DAYS * 86_400_000) throw new AppError(`Refunds can only be requested within ${WINDOW_DAYS} days. Ask the owner.`, 400);

  const [duplicate, open] = await Promise.all([
    prisma.refundRequest.findFirst({ where: { saleId, status: "PENDING" }, select: { id: true } }),
    prisma.refundRequest.count({ where: { requestedById: ctx.staffId, status: "PENDING" } }),
  ]);
  if (duplicate) throw new AppError("A refund request for this sale is already waiting for the owner.", 409);
  if (open >= MAX_OPEN_PER_STAFF) throw new AppError("You have too many requests waiting. Ask the owner to clear them first.", 429);

  let amount = num(sale.total) - num(sale.refundedTotal);
  let items: Prisma.InputJsonValue | undefined;

  if (lines && lines.length > 0) {
    const plan = computeReturn(sale, lines);
    amount = plan.amount;
    items = plan.picked.map(({ item, quantity }) => ({ itemId: item.id, name: item.name, quantity }));
  } else if (num(sale.refundedTotal) > 0) {
    throw new AppError("Part of this sale was already returned. Choose the items to return.", 400);
  }

  const request = await prisma.refundRequest.create({
    data: {
      bizProfileId: ctx.bizProfileId,
      storeId: ctx.storeId,
      saleId,
      receiptNumber: sale.receiptNumber,
      amount,
      reason,
      items,
      restock,
      requestedById: ctx.staffId,
      requestedByName: staff.name,
    },
  });

  const what = items ? `${(items as unknown as RequestItem[]).reduce((sum, item) => sum + item.quantity, 0)} item(s) from` : "all of";
  await createNotification(profile.userId, {
    type: "ALERT",
    title: "Refund requested",
    message: `${staff.name} wants to return ${what} ${sale.receiptNumber} (${profile.currency} ${amount.toLocaleString()}): ${reason}`,
    actionUrl: "/merchant/refunds",
  });

  return serialize(request);
}

export async function listMine(ctx: StaffContext) {
  const rows = await prisma.refundRequest.findMany({ where: { requestedById: ctx.staffId }, orderBy: { createdAt: "desc" }, take: 30 });
  return rows.map(serialize);
}

export async function listForOwner(userId: string) {
  const since = new Date(Date.now() - 30 * 86_400_000);
  const rows = await prisma.refundRequest.findMany({
    where: { bizProfile: { userId }, OR: [{ status: "PENDING" }, { decidedAt: { gte: since } }] },
    orderBy: { createdAt: "desc" },
    take: 150,
  });
  return rows.map(serialize);
}

export async function pendingCount(userId: string) {
  return prisma.refundRequest.count({ where: { bizProfile: { userId }, status: "PENDING" } });
}

async function ownedRequest(userId: string, id: string) {
  const request = await prisma.refundRequest.findFirst({ where: { id, bizProfile: { userId } } });
  if (!request) throw new AppError("Request not found", 404);
  return request;
}

export async function approve(userId: string, id: string, ownerName: string, refundTo: "ORIGINAL" | "CREDIT" = "ORIGINAL") {
  const request = await ownedRequest(userId, id);

  const claimed = await prisma.refundRequest.updateMany({
    where: { id, status: "PENDING" },
    data: { status: "APPROVED", decidedByName: ownerName, decidedAt: new Date() },
  });
  if (claimed.count === 0) throw new AppError("This request was already handled.", 409);

  let lines = Array.isArray(request.items) ? (request.items as unknown as RequestItem[]).map((item) => ({ itemId: item.itemId, quantity: item.quantity })) : null;

  try {
    if (!lines && refundTo === "CREDIT") {
      const sale = await prisma.bizSale.findFirst({ where: { id: request.saleId, userId }, include: { items: true } });
      if (!sale) throw new AppError("Sale not found", 404);
      lines = sale.items.filter((item) => item.quantity - item.returned > 0).map((item) => ({ itemId: item.id, quantity: item.quantity - item.returned }));
    }
    if (lines) await processReturn(userId, request.saleId, lines, { restock: request.restock, refundTo, actor: { type: "OWNER", id: userId, name: ownerName } });
    else await businessService.updateSaleStatus(userId, request.saleId, "REFUNDED");
  } catch (err) {
    await prisma.refundRequest.updateMany({ where: { id }, data: { status: "PENDING", decidedByName: null, decidedAt: null } });
    throw err;
  }

  await prisma.bizStaffActivity.create({
    data: { staffId: request.requestedById, bizProfileId: request.bizProfileId, action: "REFUND_ISSUED", description: `Refund approved for ${request.receiptNumber}` },
  });
  void sendPushToStaff([request.requestedById], { title: "Refund approved", body: `${request.receiptNumber} was refunded by ${ownerName}.`, data: { kind: "refund", requestId: id } }).catch(() => {});

  return { ok: true };
}

export async function decline(userId: string, id: string, note: string | undefined, ownerName: string) {
  const request = await ownedRequest(userId, id);

  const claimed = await prisma.refundRequest.updateMany({
    where: { id, status: "PENDING" },
    data: { status: "DECLINED", decidedByName: ownerName, decisionNote: note || null, decidedAt: new Date() },
  });
  if (claimed.count === 0) throw new AppError("This request was already handled.", 409);

  void sendPushToStaff([request.requestedById], { title: "Refund declined", body: `${request.receiptNumber}: ${note || "The owner declined this refund."}`, data: { kind: "refund", requestId: id } }).catch(() => {});

  return { ok: true };
}