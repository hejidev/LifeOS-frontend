import { Router } from "express";
import { requireAuth } from "../middlewares/auth.middleware";
import { requireMerchant } from "../middlewares/merchant.middleware";
import { validate } from "../middlewares/validate.middleware";
import { returnSchema } from "../validators/sale-return.validator";
import * as controller from "../controllers/sale-return.controller";

const router = Router();
router.use(requireAuth, requireMerchant);
router.post("/", validate(returnSchema), controller.create);

export default router;