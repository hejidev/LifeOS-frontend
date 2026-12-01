import { Router } from "express";
import { requireAuth } from "../middlewares/auth.middleware";
import { requireMerchant } from "../middlewares/merchant.middleware";
import { validate } from "../middlewares/validate.middleware";
import { createOrderSchema, receiveOrderSchema, supplierSchema, updateSupplierSchema } from "../validators/purchasing.validator";
import * as controller from "../controllers/purchasing.controller";

const router = Router();
router.use(requireAuth, requireMerchant);

router.get("/suppliers", controller.suppliers);
router.post("/suppliers", validate(supplierSchema), controller.createSupplier);
router.patch("/suppliers/:id", validate(updateSupplierSchema), controller.updateSupplier);

router.get("/orders", controller.orders);
router.post("/orders", validate(createOrderSchema), controller.createOrder);
router.get("/orders/:id", controller.order);
router.post("/orders/:id/place", controller.placeOrder);
router.post("/orders/:id/receive", validate(receiveOrderSchema), controller.receiveOrder);
router.post("/orders/:id/cancel", controller.cancelOrder);

export default router;