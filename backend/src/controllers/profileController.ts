import type { Request, RequestHandler } from "express";
import { fileTypeFromBuffer } from "file-type";
import { getOwnListings } from "../services/listingService.js";
import { AvatarUploadError, replaceAvatar } from "../services/avatarService.js";
import { getOwnProfile, getPublicProfile, updateOwnProfile } from "../services/profileService.js";
import { profileIdSchema, updateProfileSchema } from "../schemas/profileSchema.js";

function handleProfile(action: RequestHandler): RequestHandler {
  return async (req, res, next) => {
    try {
      await action(req, res, next);
    } catch (error) {
      if (error instanceof AvatarUploadError) {
        res.status(502).json({ success: false, message: error.message });
        return;
      }
      console.error("Profile request failed");
      res.status(500).json({ success: false, message: "Unable to process the profile request." });
    }
  };
}

function ownProfileAction(action: (userId: string, req: Request, res: Parameters<RequestHandler>[1]) => unknown): RequestHandler {
  return handleProfile(async (req, res) => {
    if (!req.authUserId) {
      res.status(401).json({ success: false, message: "Authentication required." });
      return;
    }
    await action(req.authUserId, req, res);
  });
}

export const getOwnProfileController = ownProfileAction(async (userId, _req, res) => {
  const account = await getOwnProfile(userId);
  if (!account) return res.status(404).json({ success: false, message: "Profile not found." });
  return res.json({ success: true, ...account });
});

export const updateOwnProfileController = ownProfileAction(async (userId, req, res) => {
  const input = updateProfileSchema.safeParse(req.body);
  if (!input.success) {
    const errors = input.error.flatten();
    return res.status(400).json({
      success: false,
      message: errors.formErrors[0] ?? "Check your profile information.",
      errors: errors.fieldErrors
    });
  }
  const profile = await updateOwnProfile(userId, input.data);
  if (!profile) return res.status(404).json({ success: false, message: "Profile not found." });
  return res.json({ success: true, profile });
});

export const getPublicProfileController = handleProfile(async (req, res) => {
  const id = profileIdSchema.safeParse(req.params.userId);
  if (!id.success) {
    res.status(400).json({ success: false, message: "Invalid profile ID." });
    return;
  }
  const profile = await getPublicProfile(id.data);
  if (!profile) {
    res.status(404).json({ success: false, message: "Profile not found." });
    return;
  }

  const listings = await getOwnListings(id.data, "public");
  res.json({ success: true, profile, listings });
});

const supportedAvatars = new Set(["image/jpeg", "image/png", "image/webp"]);

export const uploadAvatarController = ownProfileAction(async (userId, req, res) => {
  const file = req.file;
  if (!file) return res.status(400).json({ success: false, message: "Choose one profile photo." });

  let detected;
  try {
    detected = await fileTypeFromBuffer(file.buffer);
  } catch {
    // Incomplete file headers can make detection fail.
  }
  if (!detected || !supportedAvatars.has(detected.mime) || file.mimetype !== detected.mime) {
    return res.status(415).json({ success: false, message: "Choose a valid JPEG, PNG, or WebP image." });
  }

  const profile = await replaceAvatar(userId, file.buffer);
  return res.json({ success: true, profile });
});
