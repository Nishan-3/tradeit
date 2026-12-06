import type { RequestHandler } from "express";
import { createPurchaseRequestSchema, purchaseRequestIdSchema } from "../schemas/purchaserequestSchema.js";
import { createPurchase, decidePurchase, getIncomingPurchases, PurchaseRequestError } from "../services/purchaserequestService.js";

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

export const incomingPurchaseRequestsController: RequestHandler = async (req, res) => {
  if (!req.authUserId) {
    res.status(401).json({ success: false, message: "Authentication required" });
    return;
  }

  try {
    const purchaseRequests = await getIncomingPurchases(req.authUserId);
    res.json({ success: true, purchaseRequests });
  } catch (error) {
    console.error("Failed to load incoming purchase requests:", error);
    res.status(500).json({ success: false, message: "Unable to load incoming offers" });
  }
};

export function decidePurchaseRequestController(decision: "accept" | "reject"): RequestHandler {
  return async (req, res) => {
    if (!req.authUserId) {
      res.status(401).json({ success: false, message: "Authentication required" });
      return;
    }

    const result = purchaseRequestIdSchema.safeParse(req.params.id);
    if (!result.success) {
      res.status(400).json({ success: false, message: "Invalid purchase request ID" });
      return;
    }

    try {
      const outcome = await decidePurchase(req.authUserId, result.data, decision);
      res.json({ success: true, ...outcome });
    } catch (error) {
      if (error instanceof PurchaseRequestError) {
        res.status(error.status).json({ success: false, message: error.message });
        return;
      }

      console.error(`Failed to ${decision} purchase request:`, error);
      res.status(500).json({ success: false, message: `Unable to ${decision} offer` });
    }
  };
}
