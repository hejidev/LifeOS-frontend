import type { Response } from "express";
import { asyncHandler } from "../lib/errors";
import type { AuthenticatedRequest } from "../middlewares/auth.middleware";
import * as credit from "../services/credit.service";
import { payPendingWithCredit } from "../services/credit-pay.service";

const name = (req: AuthenticatedRequest) => req.user!.name ?? "Owner";

export const summary = asyncHandler(async (req: AuthenticatedRequest, res: Response) => res.json(await credit.getSummary(req.user!.id)));
export const customer = asyncHandler(async (req: AuthenticatedRequest, res: Response) => res.json(await credit.getCustomerCredit(req.user!.id, req.params.id)));
export const adjust = asyncHandler(async (req: AuthenticatedRequest, res: Response) =>
  res.json(await credit.adjustCredit(req.user!.id, req.params.id, req.body.amount, req.body.reason, name(req)))
);
export const pay = asyncHandler(async (req: AuthenticatedRequest, res: Response) =>
  res.json(await payPendingWithCredit(req.user!.id, req.params.id, req.body.amount, { type: "OWNER", id: req.user!.id, name: name(req) }))
);