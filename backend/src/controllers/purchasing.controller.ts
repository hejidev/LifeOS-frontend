import type { Response } from "express";
import { asyncHandler } from "../lib/errors";
import type { AuthenticatedRequest } from "../middlewares/auth.middleware";
import * as service from "../services/purchasing.service";

const actor = (req: AuthenticatedRequest) => req.user!.name ?? "Owner";
const text = (value: unknown) => (typeof value === "string" && value ? value : undefined);

export const suppliers = asyncHandler(async (req: AuthenticatedRequest, res: Response) => res.json({ suppliers: await service.listSuppliers(req.user!.id) }));
export const createSupplier = asyncHandler(async (req: AuthenticatedRequest, res: Response) => res.status(201).json({ supplier: await service.createSupplier(req.user!.id, req.body) }));
export const updateSupplier = asyncHandler(async (req: AuthenticatedRequest, res: Response) => res.json({ supplier: await service.updateSupplier(req.user!.id, req.params.id, req.body) }));

export const orders = asyncHandler(async (req: AuthenticatedRequest, res: Response) =>
  res.json({ orders: await service.listOrders(req.user!.id, { status: text(req.query.status), storeId: text(req.query.storeId) }) })
);
export const order = asyncHandler(async (req: AuthenticatedRequest, res: Response) => res.json({ order: await service.getOrder(req.user!.id, req.params.id) }));
export const createOrder = asyncHandler(async (req: AuthenticatedRequest, res: Response) => res.status(201).json({ order: await service.createOrder(req.user!.id, req.body, actor(req)) }));
export const placeOrder = asyncHandler(async (req: AuthenticatedRequest, res: Response) => res.json({ order: await service.placeOrder(req.user!.id, req.params.id) }));
export const cancelOrder = asyncHandler(async (req: AuthenticatedRequest, res: Response) => res.json({ order: await service.cancelOrder(req.user!.id, req.params.id) }));
export const receiveOrder = asyncHandler(async (req: AuthenticatedRequest, res: Response) => res.json({ order: await service.receiveOrder(req.user!.id, req.params.id, req.body, actor(req)) }));