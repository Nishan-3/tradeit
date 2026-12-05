import { Router } from "express";
import { createPurchaseRequestController } from "../controllers/purchaserequestController.js";
import { requireAuth } from "../middleware/requireAuth.js";

const router = Router();

router.post("/", requireAuth, createPurchaseRequestController);

export default router;
