import { Router } from "express";
import { limitByAccount, limitByIp } from "../middleware/rateLimit.js";
import { requireAuth } from "../middleware/requireAuth.js";
import { getAllListingsController, getOwnListingsController, getListingByIdController, createListingController,updateListingController,deleteListingController} from "../controllers/listingController.js";
import { uploadImages } from "../middleware/uploadImages.js";
import { uploadListingImagesController } from "../controllers/listingImageController.js";
const router = Router();

router.get("/", limitByIp("marketplace-search", 120, 60), getAllListingsController);
router.get("/mine", requireAuth, getOwnListingsController);
router.get("/:id", getListingByIdController);

router.post("/", requireAuth, limitByAccount("listing-create", 30, 3600), createListingController)
router.patch('/:id',requireAuth,updateListingController)
router.delete('/:id',requireAuth,deleteListingController)
router.post("/:id/images",requireAuth, limitByAccount("listing-images", 30, 3600), uploadImages.array("images", 5),uploadListingImagesController);
  
export default router;