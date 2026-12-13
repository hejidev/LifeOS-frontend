import { Router } from "express";
import { requireAuth } from "../middlewares/auth.middleware";
import { requireMerchant } from "../middlewares/merchant.middleware";
import { validate } from "../middlewares/validate.middleware";
import { receiveBatchSchema, updateBatchSchema } from "../validators/inventory.validator";
import * as controller from "../controllers/inventory.controller";

const router = Router();
router.use(requireAuth, requireMerchant);

router.get("/expiry", controller.expiry);
router.get("/products/:id/batches", controller.batches);
router.post("/batches", validate(receiveBatchSchema), controller.receive);
router.patch("/batches/:id", validate(updateBatchSchema), controller.update);
router.delete("/batches/:id", controller.remove);

export default router;