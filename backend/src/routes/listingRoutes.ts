import { Router } from "express";
import { requireAuth } from "../middleware/requireAuth.js";
import { getAllListingsController, getOwnListingsController, getListingByIdController, createListingController,updateListingController,deleteListingController} from "../controllers/listingController.js";
import { uploadImages } from "../middleware/uploadImages.js";
import { uploadListingImagesController } from "../controllers/listingImageController.js";
const router = Router();

router.get("/",getAllListingsController )
router.get("/mine", requireAuth, getOwnListingsController);
router.get("/:id", getListingByIdController);

router.post("/", requireAuth,createListingController)
router.patch('/:id',requireAuth,updateListingController)
router.delete('/:id',requireAuth,deleteListingController)
router.post("/:id/images",requireAuth,uploadImages.array("images", 5),uploadListingImagesController);
  
export default router;