import { Router } from "express";
import { requireAuth } from "../middlewares/auth.middleware";
import { requireMerchant } from "../middlewares/merchant.middleware";
import { validate } from "../middlewares/validate.middleware";
import { adjustCreditSchema, payWithCreditSchema } from "../validators/store-credit.validator";
import * as controller from "../controllers/store-credit.controller";

const router = Router();
router.use(requireAuth, requireMerchant);

router.get("/summary", controller.summary);
router.get("/customers/:id", controller.customer);
router.post("/customers/:id/adjust", validate(adjustCreditSchema), controller.adjust);
router.post("/sales/:id/pay", validate(payWithCreditSchema), controller.pay);

export default router;