import express  from "express";
import 'dotenv/config'
import { requireAuth } from "./middleware/requireAuth.js";
import listingRoutes from './routes/listingRoutes.js'
import authRoutes from "./routes/authRoutes.js";
import purchaseRequestRoutes from "./routes/purchaserequestRoutes.js";
import tradeOfferRoutes from "./routes/tradeOfferRoutes.js";
import purchaseExchangeRoutes, { tradeExchangeRoutes } from "./routes/purchaseExchangeRoutes.js";
const app = express()

app.use("/api/purchase-exchanges", purchaseExchangeRoutes);
app.use("/api/trade-exchanges", tradeExchangeRoutes);
app.use(express.json())

const PORT = Number(process.env.PORT)||4000;

app.use('/api/listings',listingRoutes)
app.use("/api/auth", authRoutes);
app.use("/api/purchase-requests", purchaseRequestRoutes);
app.use("/api/trade-offers", tradeOfferRoutes);
app.get("/api/auth/me", requireAuth, (req, res) => {
  return res.status(200).json({
    success: true,
    userId: req.authUserId
  });
});

app.listen(PORT,()=>{
    console.log(`server running  on port ${PORT}`)
})