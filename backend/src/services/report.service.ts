import { prisma } from "../config/prisma";
import { AppError } from "../lib/errors";
import * as storeService from "./store.service";

const num = (value: unknown) => (value == null ? 0 : Number(value));

export function dayBounds(date: string, offsetMinutes: number) {
  const [year, month, day] = date.split("-").map(Number);
  const start = new Date(Date.UTC(year, month - 1, day) - offsetMinutes * 60000);
  return { start, end: new Date(start.getTime() + 86400000) };
}

function tally<T>(rows: T[], keyOf: (row: T) => string, totalOf: (row: T) => number) {
  const map = new Map<string, { count: number; total: number }>();
  for (const row of rows) {
    const key = keyOf(row);
    const current = map.get(key) ?? { count: 0, total: 0 };
    current.count += 1;
    current.total += totalOf(row);
    map.set(key, current);
  }
  return map;
}

export async function getDailyReport(userId: string, params: { date: string; offsetMinutes: number; storeId?: string }) {
  const profile = await prisma.bizProfile.findUnique({ where: { userId }, select: { id: true, businessName: true, currency: true } });
  if (!profile) throw new AppError("Merchant profile not found", 404);

  const storeId = params.storeId ? await storeService.resolveStoreId(userId, params.storeId) : undefined;
  const { start, end } = dayBounds(params.date, params.offsetMinutes);
  const storeFilter = storeId ? { storeId } : {};

  const [sales, expenses] = await Promise.all([
    prisma.bizSale.findMany({ where: { userId, createdAt: { gte: start, lt: end }, ...storeFilter }, include: { items: true } }),
    prisma.bizExpense.findMany({ where: { userId, date: { gte: start, lt: end }, ...storeFilter } }),
  ]);

  const [creditRows, creditTotal] = await Promise.all([
    prisma.creditEntry.findMany({ where: { bizProfileId: profile.id, createdAt: { gte: start, lt: end }, ...storeFilter }, select: { kind: true, amount: true } }),
    prisma.bizCustomer.aggregate({ where: { userId }, _sum: { creditBalance: true } }),
  ]);
  const creditIssued = creditRows.filter((row) => row.kind === "ISSUE").reduce((sum, row) => sum + num(row.amount), 0);
  const creditSpent = creditRows.filter((row) => row.kind === "SPEND").reduce((sum, row) => sum - num(row.amount), 0);

  const paid = sales.filter((sale) => sale.status === "PAID");
  const refunded = sales.filter((sale) => sale.status === "REFUNDED");
  const awaiting = paid.filter((sale) => sale.confirmation === "AWAITING");
  const disputed = paid.filter((sale) => sale.confirmation === "DISPUTED");
  const unconfirmed = [...awaiting, ...disputed];

  const revenue = paid.reduce((sum, sale) => sum + num(sale.total) - num(sale.refundedTotal), 0);
  const awaitingTotal = awaiting.reduce((sum, sale) => sum + num(sale.total), 0);
  const disputedTotal = disputed.reduce((sum, sale) => sum + num(sale.total), 0);
  const expenseTotal = expenses.reduce((sum, expense) => sum + num(expense.amount), 0);

  const staffIds = [...new Set(paid.map((sale) => sale.staffId).filter((id): id is string => !!id))];
  const staff = staffIds.length > 0 ? await prisma.bizStaff.findMany({ where: { id: { in: staffIds } }, select: { id: true, name: true } }) : [];
  const staffNames = new Map(staff.map((member) => [member.id, member.name]));

  const hourly = Array.from({ length: 24 }, (_, hour) => ({ hour, total: 0, count: 0 }));
  for (const sale of paid) {
    const hour = new Date(sale.createdAt.getTime() + params.offsetMinutes * 60000).getUTCHours();
    hourly[hour].total += num(sale.total);
    hourly[hour].count += 1;
  }

  const products = new Map<string, { name: string; units: number; revenue: number }>();
  for (const sale of paid) {
    for (const item of sale.items) {
      const key = item.productId ?? item.name;
      const current = products.get(key) ?? { name: item.name, units: 0, revenue: 0 };
      current.units += item.quantity;
      current.revenue += num(item.lineTotal);
      products.set(key, current);
    }
  }

  const unconfirmedByMethod = new Map<string, number>();
  for (const sale of unconfirmed) unconfirmedByMethod.set(sale.paymentMethod, (unconfirmedByMethod.get(sale.paymentMethod) ?? 0) + num(sale.total));

  return {
    date: params.date,
    businessName: profile.businessName,
    currency: profile.currency,
    summary: {
      revenue,
      confirmedRevenue: revenue - awaitingTotal - disputedTotal,
      awaitingCount: awaiting.length,
      awaitingTotal,
      disputedCount: disputed.length,
      disputedTotal,
      orders: paid.length,
      avgOrderValue: paid.length > 0 ? Math.round(revenue / paid.length) : 0,
      discounts: paid.reduce((sum, sale) => sum + num(sale.discount), 0),
      refundedCount: refunded.length + paid.filter((sale) => num(sale.refundedTotal) > 0).length,
      refundedTotal: refunded.reduce((sum, sale) => sum + num(sale.total), 0) + paid.reduce((sum, sale) => sum + num(sale.refundedTotal), 0),
      expenses: expenseTotal,
      expenseCount: expenses.length,
      net: revenue - expenseTotal,
      creditIssued,
      creditSpent,
      creditOutstanding: num(creditTotal._sum.creditBalance),
      needsReview: sales.filter((sale) => sale.needsReview).length,
      creditCount: sales.filter((sale) => sale.status === "PENDING").length,
      creditTotal: sales.filter((sale) => sale.status === "PENDING").reduce((sum, sale) => sum + num(sale.total), 0),
    },
    byPayment: [...tally(paid, (sale) => sale.paymentMethod, (sale) => num(sale.total))]
      .map(([method, value]) => ({ method, ...value, unconfirmed: unconfirmedByMethod.get(method) ?? 0 }))
      .sort((a, b) => b.total - a.total),
    byStaff: [...tally(paid, (sale) => sale.staffId ?? "unassigned", (sale) => num(sale.total))]
      .map(([id, value]) => ({ id: id === "unassigned" ? null : id, name: id === "unassigned" ? "Owner or unassigned" : staffNames.get(id) ?? "Former staff", ...value }))
      .sort((a, b) => b.total - a.total),
    hourly,
    topProducts: [...products.values()].sort((a, b) => b.revenue - a.revenue).slice(0, 5),
  };
}

export async function getShiftSummary(userId: string, staffId: string, since: Date) {
  const profile = await prisma.bizProfile.findUnique({ where: { userId }, select: { currency: true } });
  const [sales, refunds] = await Promise.all([
    prisma.bizSale.findMany({
      where: { userId, staffId, status: "PAID", createdAt: { gte: since } },
      include: { items: { select: { quantity: true } } },
    }),
    prisma.bizSale.aggregate({
      where: { userId, staffId, status: "REFUNDED", createdAt: { gte: since } },
      _count: true,
      _sum: { total: true },
    }),
  ]);

  const awaiting = sales.filter((sale) => sale.confirmation === "AWAITING");

  return {
    since: since.toISOString(),
    currency: profile?.currency ?? "NGN",
    orders: sales.length,
    revenue: sales.reduce((sum, sale) => sum + num(sale.total), 0),
    items: sales.reduce((sum, sale) => sum + sale.items.reduce((inner, item) => inner + item.quantity, 0), 0),
    discounts: sales.reduce((sum, sale) => sum + num(sale.discount), 0),
    byPayment: [...tally(sales, (sale) => sale.paymentMethod, (sale) => num(sale.total))].map(([method, value]) => ({ method, ...value })).sort((a, b) => b.total - a.total),
    refunded: { count: refunds._count, total: num(refunds._sum.total) },
    awaiting: { count: awaiting.length, total: awaiting.reduce((sum, sale) => sum + num(sale.total), 0) },
  };
}

export async function getAttention(userId: string, storeId?: string) {
  const resolved = storeId ? await storeService.resolveStoreId(userId, storeId) : undefined;
  const scope = resolved ? { storeId: resolved } : {};

  const [inventory, needsReview, owed, unconfirmed, pendingRefunds] = await Promise.all([
    prisma.storeInventory.findMany({
      where: { product: { userId, active: true }, ...(resolved ? { storeId: resolved } : {}) },
      select: { stock: true, lowStockAt: true },
    }),
    prisma.bizSale.count({ where: { userId, needsReview: true, ...scope } }),
    prisma.bizSale.aggregate({ where: { userId, status: "PENDING" }, _sum: { total: true, amountPaid: true }, _count: true }),
    prisma.bizSale.aggregate({
      where: { userId, status: "PAID", confirmation: { in: ["AWAITING", "DISPUTED"] }, ...scope },
      _sum: { total: true },
      _count: true,
    }),
    prisma.refundRequest.count({ where: { bizProfile: { userId }, status: "PENDING" } }),
  ]);

  return {
    lowStock: inventory.filter((row) => row.stock <= row.lowStockAt).length,
    needsReview,
    owedCount: owed._count,
    owedTotal: Math.round((num(owed._sum.total) - num(owed._sum.amountPaid)) * 100) / 100,
    unconfirmedCount: unconfirmed._count,
    unconfirmedTotal: num(unconfirmed._sum.total),
    pendingRefunds,
  };
}