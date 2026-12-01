import { Router } from "express";
import { requireAuth } from "../middlewares/auth.middleware";
import { requireMerchant } from "../middlewares/merchant.middleware";
import { validate } from "../middlewares/validate.middleware";
import { declineRefundSchema } from "../validators/refund-request.validator";
import * as controller from "../controllers/refund-request.controller";

const router = Router();
router.use(requireAuth, requireMerchant);

router.get("/", controller.ownerList);
router.get("/count", controller.ownerCount);
router.post("/:id/approve", controller.ownerApprove);
router.post("/:id/decline", validate(declineRefundSchema), controller.ownerDecline);

export default router;