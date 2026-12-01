import { Router } from "express";
import { requireAuth } from "../middlewares/auth.middleware";
import { requireMerchant } from "../middlewares/merchant.middleware";
import { validate } from "../middlewares/validate.middleware";
import { createStocktakeSchema, saveCountsSchema } from "../validators/stocktake.validator";
import * as controller from "../controllers/stocktake.controller";

const router = Router();
router.use(requireAuth, requireMerchant);

router.get("/", controller.list);
router.post("/", validate(createStocktakeSchema), controller.create);
router.get("/:id", controller.get);
router.patch("/:id/counts", validate(saveCountsSchema), controller.saveCounts);
router.post("/:id/complete", controller.complete);
router.post("/:id/cancel", controller.cancel);

export default router;