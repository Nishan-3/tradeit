import multer from "multer";

export const uploadImages = multer({
  storage: multer.memoryStorage(),

  limits: {
    fileSize: 5 * 1024 * 1024, // 5 MB per image
    files: 5,                  // Maximum 5 files per request
    fields: 0,
    parts: 6
  }
});