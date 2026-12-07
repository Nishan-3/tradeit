import { Router } from "express";
import { limitByAccount } from "../middleware/rateLimit.js";
import { createPurchaseRequestController, decidePurchaseRequestController, incomingPurchaseRequestsController } from "../controllers/purchaserequestController.js";
import { requireAuth } from "../middleware/requireAuth.js";

const router = Router();

router.post("/", requireAuth, limitByAccount("purchase-create", 30, 900), createPurchaseRequestController);

router.get("/incoming", requireAuth, incomingPurchaseRequestsController);
router.patch("/:id/accept", requireAuth, decidePurchaseRequestController("accept"));
router.patch("/:id/reject", requireAuth, decidePurchaseRequestController("reject"));

export default router;
