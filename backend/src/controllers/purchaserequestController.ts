import type { RequestHandler } from "express";
import { createPurchaseRequestSchema } from "../schemas/purchaserequestSchema.js";
import { createPurchase, PurchaseRequestError } from "../services/purchaserequestService.js";

export const createPurchaseRequestController: RequestHandler = async (req, res) => {
  const buyerId = req.authUserId;
  if (!buyerId) {
    res.status(401).json({ success: false, message: "Authentication required" });
    return;
  }

  const result = createPurchaseRequestSchema.safeParse(req.body);
  if (!result.success) {
    res.status(400).json({ success: false, errors: result.error.flatten() });
    return;
  }

  try {
    const purchaseRequest = await createPurchase(buyerId, result.data);
    res.status(201).json({ success: true, purchaseRequest });
  } catch (error) {
    if (error instanceof PurchaseRequestError) {
      res.status(error.status).json({ success: false, message: error.message });
      return;
    }

    console.error("Failed to create purchase request:", error);
    res.status(500).json({ success: false, message: "Unable to create purchase request" });
  }
};
