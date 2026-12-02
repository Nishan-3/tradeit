import { Router } from "express";
import { requireAuth } from "../middleware/requireAuth.js";
import { getAllListingsController ,createListingController} from "../controllers/listingController.js";
const router = Router();

router.get("/",getAllListingsController )

router.post("/", requireAuth,createListingController)
  
export default router;