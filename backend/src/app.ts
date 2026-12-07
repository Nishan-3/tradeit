import express from "express";
import { verifyDatabase } from "./config/release.js";
import { requireAuth } from "./middleware/requireAuth.js";
import { configureApiSecurity, handleApiError } from "./middleware/apiSecurity.js";
import messagingRoutes from "./routes/messagingRoutes.js";
import listingRoutes from "./routes/listingRoutes.js";
import authRoutes from "./routes/authRoutes.js";
import purchaseRequestRoutes from "./routes/purchaserequestRoutes.js";
import tradeOfferRoutes from "./routes/tradeOfferRoutes.js";
import purchaseExchangeRoutes, { tradeExchangeRoutes } from "./routes/purchaseExchangeRoutes.js";
import profileRoutes, { publicProfileRoutes } from "./routes/profileRoutes.js";

export function createApp() {
  const app = express();
  configureApiSecurity(app);

  app.get("/health", async (_req, res) => {
    res.set("Cache-Control", "no-store");
    try {
      await verifyDatabase();
      res.json({ status: "ok" });
    } catch {
      res.status(503).json({ status: "unavailable" });
    }
  });

  app.use("/api/purchase-exchanges", purchaseExchangeRoutes);
  app.use("/api/trade-exchanges", tradeExchangeRoutes);
  app.use("/api", express.json({ limit: "16kb", inflate: false }));
  app.use("/api/listings", listingRoutes);
  app.use("/api/conversations", messagingRoutes);
  app.use("/api/auth", authRoutes);
  app.use("/api/profile", profileRoutes);
  app.use("/api/profiles", publicProfileRoutes);
  app.use("/api/purchase-requests", purchaseRequestRoutes);
  app.use("/api/trade-offers", tradeOfferRoutes);

  app.get("/api/auth/me", requireAuth, (req, res) => {
    res.json({ success: true, userId: req.authUserId });
  });

  app.use("/api", (_req, res) => {
    res.status(404).json({ success: false, message: "API endpoint not found." });
  });
  app.use(handleApiError);
  return app;
}
