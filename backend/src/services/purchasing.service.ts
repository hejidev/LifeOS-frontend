import { Prisma } from "@prisma/client";
import { prisma } from "../config/prisma";
import { AppError } from "../lib/errors";
import * as storeService from "./store.service";

const num = (value: unknown) => (value == null ? 0 : Number(value));
const round = (value: number) => Math.round(value * 100) / 100;

const ORDER_INCLUDE = { items: true, supplier: { select: { id: true, name: true } } } as const;
type OrderRow = Prisma.PurchaseOrderGetPayload<{ include: typeof ORDER_INCLUDE }>;

async function profileOf(userId: string) {
  const profile = await prisma.bizProfile.findUnique({ where: { userId }, select: { id: true } });
  if (!profile) throw new AppError("Merchant profile not found", 404);
  return profile;
}

function serializeOrder(order: OrderRow) {
  return {
    id: order.id,
    number: order.number,
    status: order.status,
    note: order.note,
    supplierId: order.supplierId,
    supplierName: order.supplier?.name ?? null,
    storeId: order.storeId,
    total: num(order.total),
    createdByName: order.createdByName,
    orderedAt: order.orderedAt ? order.orderedAt.toISOString() : null,
    receivedAt: order.receivedAt ? order.receivedAt.toISOString() : null,
    createdAt: order.createdAt.toISOString(),
    unitsOrdered: order.items.reduce((sum, item) => sum + item.quantity, 0),
    unitsReceived: order.items.reduce((sum, item) => sum + item.received, 0),
    items: order.items.map((item) => ({
      id: item.id,
      productId: item.productId,
      name: item.name,
      quantity: item.quantity,
      received: item.received,
      unitCost: num(item.unitCost),
    })),
  };
}

const serializeSupplier = (row: { id: string; name: string; phone: string | null; email: string | null; notes: string | null; active: boolean; _count?: { orders: number } }) => ({
  id: row.id,
  name: row.name,
  phone: row.phone,
  email: row.email,
  notes: row.notes,
  active: row.active,
  orderCount: row._count?.orders ?? 0,
});

export async function listSuppliers(userId: string) {
  const profile = await profileOf(userId);
  const rows = await prisma.supplier.findMany({
    where: { bizProfileId: profile.id },
    include: { _count: { select: { orders: true } } },
    orderBy: [{ active: "desc" }, { name: "asc" }],
  });
  return rows.map(serializeSupplier);
}

export async function createSupplier(userId: string, data: { name: string; phone?: string; email?: string; notes?: string }) {
  const profile = await profileOf(userId);
  try {
    const row = await prisma.supplier.create({
      data: { bizProfileId: profile.id, name: data.name, phone: data.phone || null, email: data.email || null, notes: data.notes || null },
    });
    return serializeSupplier(row);
  } catch (err: any) {
    if (err?.code === "P2002") throw new AppError("You already have a supplier with that name.", 409);
    throw err;
  }
}

export async function updateSupplier(userId: string, id: string, data: { name?: string; phone?: string | null; email?: string | null; notes?: string | null; active?: boolean }) {
  const profile = await profileOf(userId);
  const existing = await prisma.supplier.findFirst({ where: { id, bizProfileId: profile.id } });
  if (!existing) throw new AppError("Supplier not found", 404);
  try {
    const row = await prisma.supplier.update({
      where: { id },
      data: {
        ...(data.name !== undefined && { name: data.name }),
        ...(data.phone !== undefined && { phone: data.phone || null }),
        ...(data.email !== undefined && { email: data.email || null }),
        ...(data.notes !== undefined && { notes: data.notes || null }),
        ...(data.active !== undefined && { active: data.active }),
      },
    });
    return serializeSupplier(row);
  } catch (err: any) {
    if (err?.code === "P2002") throw new AppError("You already have a supplier with that name.", 409);
    throw err;
  }
}

export async function listOrders(userId: string, filter: { status?: string; storeId?: string }) {
  const profile = await profileOf(userId);
  const rows = await prisma.purchaseOrder.findMany({
    where: {
      bizProfileId: profile.id,
      ...(filter.storeId ? { storeId: filter.storeId } : {}),
      ...(filter.status && filter.status !== "all" ? { status: filter.status as any } : {}),
    },
    include: ORDER_INCLUDE,
    orderBy: { createdAt: "desc" },
    take: 150,
  });
  return rows.map(serializeOrder);
}

export async function getOrder(userId: string, id: string) {
  const profile = await profileOf(userId);
  const row = await prisma.purchaseOrder.findFirst({ where: { id, bizProfileId: profile.id }, include: ORDER_INCLUDE });
  if (!row) throw new AppError("Order not found", 404);
  return serializeOrder(row);
}

export async function createOrder(
  userId: string,
  input: { supplierId?: string; storeId?: string; note?: string; place: boolean; items: { productId: string; quantity: number; unitCost: number }[] },
  actorName: string
) {
  const profile = await profileOf(userId);
  const storeId = await storeService.resolveStoreId(userId, input.storeId);

  if (input.supplierId) {
    const supplier = await prisma.supplier.findFirst({ where: { id: input.supplierId, bizProfileId: profile.id, active: true }, select: { id: true } });
    if (!supplier) throw new AppError("Supplier not found or inactive", 404);
  }

  const merged = new Map<string, { quantity: number; unitCost: number }>();
  for (const item of input.items) {
    const current = merged.get(item.productId);
    merged.set(item.productId, { quantity: (current?.quantity ?? 0) + item.quantity, unitCost: item.unitCost });
  }

  const products = await prisma.bizProduct.findMany({ where: { userId, id: { in: [...merged.keys()] } }, select: { id: true, name: true } });
  if (products.length !== merged.size) throw new AppError("One of the products no longer exists.", 400);

  const rows = products.map((product) => {
    const line = merged.get(product.id)!;
    return { productId: product.id, name: product.name, quantity: line.quantity, unitCost: line.unitCost };
  });
  const total = round(rows.reduce((sum, row) => sum + row.quantity * row.unitCost, 0));

  const created = await prisma.purchaseOrder.create({
    data: {
      bizProfileId: profile.id,
      storeId,
      supplierId: input.supplierId ?? null,
      number: `PO-${Date.now().toString(36).toUpperCase()}`,
      status: input.place ? "ORDERED" : "DRAFT",
      note: input.note || null,
      total,
      createdByName: actorName,
      orderedAt: input.place ? new Date() : null,
      items: { create: rows },
    },
    include: ORDER_INCLUDE,
  });
  return serializeOrder(created);
}

export async function placeOrder(userId: string, id: string) {
  const profile = await profileOf(userId);
  const claimed = await prisma.purchaseOrder.updateMany({
    where: { id, bizProfileId: profile.id, status: "DRAFT" },
    data: { status: "ORDERED", orderedAt: new Date() },
  });
  if (claimed.count === 0) throw new AppError("Only a draft order can be placed.", 409);
  return getOrder(userId, id);
}

export async function cancelOrder(userId: string, id: string) {
  const profile = await profileOf(userId);
  const order = await prisma.purchaseOrder.findFirst({ where: { id, bizProfileId: profile.id }, select: { status: true } });
  if (!order) throw new AppError("Order not found", 404);

  if (order.status === "PARTIAL") {
    await prisma.purchaseOrder.update({ where: { id }, data: { status: "RECEIVED", receivedAt: new Date() } });
  } else if (order.status === "DRAFT" || order.status === "ORDERED") {
    await prisma.purchaseOrder.update({ where: { id }, data: { status: "CANCELLED" } });
  } else {
    throw new AppError("This order is already closed.", 409);
  }
  return getOrder(userId, id);
}

export async function receiveOrder(
  userId: string,
  id: string,
  input: { lines: { itemId: string; quantity: number }[]; updateCost: boolean; recordExpense: boolean },
  actorName: string
) {
  const profile = await profileOf(userId);

  const wanted = new Map<string, number>();
  for (const line of input.lines) if (line.quantity > 0) wanted.set(line.itemId, (wanted.get(line.itemId) ?? 0) + line.quantity);
  if (wanted.size === 0) throw new AppError("Enter at least one received quantity.", 400);

  await prisma.$transaction(
    async (tx) => {
      await tx.$queryRaw`SELECT id FROM "PurchaseOrder" WHERE id = ${id} FOR UPDATE`;

      const order = await tx.purchaseOrder.findFirst({ where: { id, bizProfileId: profile.id }, include: ORDER_INCLUDE });
      if (!order) throw new AppError("Order not found", 404);
      if (order.status !== "ORDERED" && order.status !== "PARTIAL") throw new AppError("This order isn't waiting for stock.", 409);

      const byId = new Map(order.items.map((item) => [item.id, item]));
      let receivedValue = 0;

      for (const [itemId, quantity] of wanted) {
        const item = byId.get(itemId);
        if (!item) throw new AppError("One of the lines doesn't belong to this order.", 400);
        const remaining = item.quantity - item.received;
        if (quantity > remaining) throw new AppError(`Only ${remaining} of ${item.name} ${remaining === 1 ? "is" : "are"} still expected.`, 400);

        const product = await tx.bizProduct.findFirst({ where: { id: item.productId, userId } });
        if (!product) throw new AppError(`${item.name} no longer exists.`, 400);

        const before = await tx.storeInventory.aggregate({ where: { productId: item.productId }, _sum: { stock: true } });
        const onHand = before._sum.stock ?? 0;
        const unitCost = num(item.unitCost);

        const key = { storeId_productId: { storeId: order.storeId, productId: item.productId } };
        const inventory = await tx.storeInventory.upsert({
          where: key,
          update: { stock: { increment: quantity } },
          create: { storeId: order.storeId, productId: item.productId, stock: quantity, lowStockAt: product.lowStockAt },
        });

        if (input.updateCost) {
          const oldCost = product.cost == null ? null : num(product.cost);
          const next = oldCost != null && onHand > 0 ? (oldCost * onHand + unitCost * quantity) / (onHand + quantity) : unitCost;
          await tx.bizProduct.update({ where: { id: product.id }, data: { cost: round(next) } });
        }

        await tx.stockMovement.create({
          data: {
            bizProfileId: profile.id,
            storeId: order.storeId,
            productId: item.productId,
            delta: quantity,
            stockAfter: inventory.stock,
            reason: "RECEIVED",
            note: `${order.number}${order.supplier ? ` from ${order.supplier.name}` : ""}`,
            actorType: "OWNER",
            actorId: userId,
            actorName,
          },
        });

        await tx.purchaseItem.update({ where: { id: item.id }, data: { received: { increment: quantity } } });
        receivedValue += quantity * unitCost;
      }

      const items = await tx.purchaseItem.findMany({ where: { orderId: id } });
      const complete = items.every((item) => item.received >= item.quantity);
      await tx.purchaseOrder.update({ where: { id }, data: { status: complete ? "RECEIVED" : "PARTIAL", receivedAt: complete ? new Date() : null } });

      if (input.recordExpense && receivedValue > 0) {
        await tx.bizExpense.create({
          data: {
            userId,
            storeId: order.storeId,
            title: `Stock purchase ${order.number}`,
            category: "INVENTORY",
            amount: round(receivedValue),
            date: new Date(),
            note: order.supplier?.name ?? undefined,
          },
        });
      }
    },
    { timeout: 30_000, maxWait: 10_000 }
  );

  return getOrder(userId, id);
}