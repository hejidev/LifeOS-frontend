import type { Response } from "express";
import { asyncHandler } from "../lib/errors";
import type { AuthenticatedRequest } from "../middlewares/auth.middleware";
import * as service from "../services/inventory.service";

const store = (req: AuthenticatedRequest) => (typeof req.query.storeId === "string" && req.query.storeId ? req.query.storeId : undefined);

export const expiry = asyncHandler(async (req: AuthenticatedRequest, res: Response) => res.json(await service.listExpiry(req.user!.id, store(req))));
export const batches = asyncHandler(async (req: AuthenticatedRequest, res: Response) => res.json({ batches: await service.listBatches(req.user!.id, req.params.id, store(req)) }));
export const receive = asyncHandler(async (req: AuthenticatedRequest, res: Response) => res.status(201).json(await service.receiveBatch(req.user!.id, req.body, req.user!.name ?? "Owner")));
export const update = asyncHandler(async (req: AuthenticatedRequest, res: Response) => res.json(await service.updateBatch(req.user!.id, req.params.id, req.body)));
export const remove = asyncHandler(async (req: AuthenticatedRequest, res: Response) => res.json(await service.deleteBatch(req.user!.id, req.params.id)));