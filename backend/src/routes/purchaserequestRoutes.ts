import { Router } from "express";
import { createPurchaseRequestController, decidePurchaseRequestController, incomingPurchaseRequestsController } from "../controllers/purchaserequestController.js";
import { requireAuth } from "../middleware/requireAuth.js";

const router = Router();

router.post("/", requireAuth, createPurchaseRequestController);

router.get("/incoming", requireAuth, incomingPurchaseRequestsController);
router.patch("/:id/accept", requireAuth, decidePurchaseRequestController("accept"));
router.patch("/:id/reject", requireAuth, decidePurchaseRequestController("reject"));

export default router;
