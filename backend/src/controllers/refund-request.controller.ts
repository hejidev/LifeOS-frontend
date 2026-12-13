import type { Response } from "express";
import { asyncHandler } from "../lib/errors";
import type { AuthenticatedRequest } from "../middlewares/auth.middleware";
import type { StaffRequest } from "../middlewares/staff-session.middleware";
import * as service from "../services/refund-request.service";

const context = (req: StaffRequest): service.StaffContext => ({
  staffId: req.staff!.staffId,
  bizProfileId: req.staff!.bizProfileId,
  storeId: req.staff!.storeId,
  role: req.staff!.role,
});

const owner = (req: AuthenticatedRequest) => req.user!.name ?? "Owner";

export const staffRecentSales = asyncHandler(async (req: StaffRequest, res: Response) =>
  res.json({ sales: await service.listRecentSales(context(req), typeof req.query.search === "string" ? req.query.search : undefined) })
);

export const staffCreate = asyncHandler(async (req: StaffRequest, res: Response) =>
  res.status(201).json({ request: await service.createRequest(context(req), req.body.saleId, req.body.reason, req.body.items, req.body.restock) })
);

export const staffList = asyncHandler(async (req: StaffRequest, res: Response) => res.json({ requests: await service.listMine(context(req)) }));

export const ownerList = asyncHandler(async (req: AuthenticatedRequest, res: Response) => res.json({ requests: await service.listForOwner(req.user!.id) }));

export const ownerCount = asyncHandler(async (req: AuthenticatedRequest, res: Response) => res.json({ count: await service.pendingCount(req.user!.id) }));

export const ownerApprove = asyncHandler(async (req: AuthenticatedRequest, res: Response) =>
  res.json(await service.approve(req.user!.id, req.params.id, owner(req), req.body.refundTo))
);

export const ownerDecline = asyncHandler(async (req: AuthenticatedRequest, res: Response) =>
  res.json(await service.decline(req.user!.id, req.params.id, req.body.note, owner(req)))
);

