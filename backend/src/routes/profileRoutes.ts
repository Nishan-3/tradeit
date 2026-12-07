import { Router } from "express";
import { limitByAccount } from "../middleware/rateLimit.js";
import type { RequestHandler } from "express";
import multer from "multer";
import {
  getOwnProfileController, getPublicProfileController, updateOwnProfileController, uploadAvatarController
} from "../controllers/profileController.js";
import { requireAuth } from "../middleware/requireAuth.js";

const profileRoutes = Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1, fields: 0, parts: 2 }
}).single("avatar");

const parseAvatar: RequestHandler = (req, res, next) => {
  if (!req.is("multipart/form-data")) {
    res.status(415).json({ success: false, message: "Send the profile photo as multipart form data." });
    return;
  }
  upload(req, res, (error?: unknown) => {
    if (!error) return next();
    if (error instanceof multer.MulterError && error.code === "LIMIT_FILE_SIZE") {
      res.status(413).json({ success: false, message: "Profile photos must be 5 MB or smaller." });
      return;
    }
    res.status(400).json({ success: false, message: "Send one file in the avatar field." });
  });
};

profileRoutes.use("/me", (_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
}, requireAuth);
profileRoutes.get("/me", getOwnProfileController);
profileRoutes.patch("/me", limitByAccount("profile-update", 30, 900), updateOwnProfileController);
profileRoutes.post("/me/avatar", limitByAccount("avatar-upload", 12, 3600), parseAvatar, uploadAvatarController);

export const publicProfileRoutes = Router();
publicProfileRoutes.get("/:userId", getPublicProfileController);
export default profileRoutes;
