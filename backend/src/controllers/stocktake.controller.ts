import type { Response } from "express";
import { asyncHandler } from "../lib/errors";
import type { AuthenticatedRequest } from "../middlewares/auth.middleware";
import * as service from "../services/stocktake.service";

const actor = (req: AuthenticatedRequest) => req.user!.name ?? "Owner";

export const list = asyncHandler(async (req: AuthenticatedRequest, res: Response) =>
  res.json({ stocktakes: await service.listStocktakes(req.user!.id, typeof req.query.storeId === "string" && req.query.storeId ? req.query.storeId : undefined) })
);
export const create = asyncHandler(async (req: AuthenticatedRequest, res: Response) => res.status(201).json({ stocktake: await service.createStocktake(req.user!.id, req.body, actor(req)) }));
export const get = asyncHandler(async (req: AuthenticatedRequest, res: Response) => res.json({ stocktake: await service.getStocktake(req.user!.id, req.params.id) }));
export const saveCounts = asyncHandler(async (req: AuthenticatedRequest, res: Response) => res.json(await service.saveCounts(req.user!.id, req.params.id, req.body.counts)));
export const complete = asyncHandler(async (req: AuthenticatedRequest, res: Response) => res.json({ summary: await service.completeStocktake(req.user!.id, req.params.id, actor(req)) }));
export const cancel = asyncHandler(async (req: AuthenticatedRequest, res: Response) => res.json(await service.cancelStocktake(req.user!.id, req.params.id)));