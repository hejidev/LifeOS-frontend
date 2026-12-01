import { Router } from "express";
import { requireStaffSession } from "../middlewares/staff-session.middleware";
import { requireStaffPermission } from "../middlewares/staff-permission.middleware";
import { validate } from "../middlewares/validate.middleware";
import { createSaleSchema, createCustomerSchema } from "../validators/business.validator";
import * as staffPosController from "../controllers/staff-pos.controller";
import { requestRefundSchema } from "../validators/refund-request.validator";
import * as refundController from "../controllers/refund-request.controller";

const router = Router();
router.use(requireStaffSession);

router.get("/products", staffPosController.getProducts);
router.get("/products/by-barcode/:barcode", staffPosController.getProductByBarcode);
router.get("/customers", staffPosController.getCustomers);
router.post("/customers", validate(createCustomerSchema), requireStaffPermission("CREATE_CUSTOMER"), staffPosController.createCustomer);
router.post("/sales", validate(createSaleSchema), requireStaffPermission("CREATE_SALE"), staffPosController.createSale);

router.get("/sales/recent", requireStaffPermission("REQUEST_REFUND"), refundController.staffRecentSales);
router.get("/refund-requests", requireStaffPermission("REQUEST_REFUND"), refundController.staffList);
router.post("/refund-requests", validate(requestRefundSchema), requireStaffPermission("REQUEST_REFUND"), refundController.staffCreate);

export default router;