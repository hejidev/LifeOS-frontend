import type { Response } from "express";
import { prisma } from "../config/prisma";
import { asyncHandler } from "../lib/errors";
import type { AuthenticatedRequest } from "../middlewares/auth.middleware";
import { processReturn } from "../services/sale-return.service";

export const create = asyncHandler(async (req: AuthenticatedRequest, res: Response) => {
  const userId = req.user!.id;
  const name = req.user!.name ?? "Owner";
  const result = await processReturn(userId, req.body.saleId, req.body.items, { restock: req.body.restock, refundTo: req.body.refundTo, actor: { type: "OWNER", id: userId, name } });
  
  await prisma.refundRequest.updateMany({
    where: { saleId: req.body.saleId, status: "PENDING" },
    data: { status: "CANCELLED", decisionNote: "The owner returned items on this sale directly.", decidedByName: name, decidedAt: new Date() },
  });

  return res.status(201).json(result);
});