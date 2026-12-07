import { Router } from "express";
import { limitByAccount } from "../middleware/rateLimit.js";
import {
  createTradeOfferController, decideTradeOfferController, eligibleListingsController,
  tradeOfferDetailsController, tradeOffersController
} from "../controllers/tradeOfferController.js";
import { requireAuth } from "../middleware/requireAuth.js";

const router = Router();
router.use((_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
}, requireAuth);

router.post("/", limitByAccount("trade-create", 30, 900), createTradeOfferController);
router.get("/incoming", tradeOffersController("incoming"));
router.get("/outgoing", tradeOffersController("outgoing"));
router.get("/eligible-listings", eligibleListingsController);
router.get("/:id", tradeOfferDetailsController);
router.patch("/:id/accept", decideTradeOfferController("accept"));
router.patch("/:id/reject", decideTradeOfferController("reject"));
router.patch("/:id/withdraw", decideTradeOfferController("withdraw"));

export default router;
