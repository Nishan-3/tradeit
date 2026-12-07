import type { Request, Response } from "express";
import { z } from "zod";
import { fileTypeFromBuffer } from "file-type";

import { pool } from "../config/db.js";
import { cloudinary } from "../config/cloudinary.js";
import { uploadImage } from "../services/listingImageService.js";

const idSchema = z.uuid();

const ALLOWED_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp"
]);

const MAX_IMAGES = 5;

export const uploadListingImagesController = async (
  req: Request,
  res: Response
) => {
  // 1. Validate listing ID
  const parsedId = idSchema.safeParse(req.params.id);

  if (!parsedId.success) {
    return res.status(400).json({
      success: false,
      message: "Invalid listing ID"
    });
  }

  const listingId = parsedId.data;

  // 2. Check authentication
  const ownerId = req.authUserId;

  if (!ownerId) {
    return res.status(401).json({
      success: false,
      message: "Authentication required"
    });
  }

  // 3. Get files uploaded through Multer
  const files = req.files;

  if (!Array.isArray(files) || files.length === 0) {
    return res.status(400).json({
      success: false,
      message: "At least one image is required"
    });
  }

  if (files.length > MAX_IMAGES) {
    return res.status(400).json({
      success: false,
      message: "Maximum 5 images allowed"
    });
  }

  // 4. Validate file contents
  for (const file of files) {
    if (file.size > 5 * 1024 * 1024) {
      return res.status(400).json({
        success: false,
        message: "Each image must be 5 MB or smaller"
      });
    }

    const detectedType = await fileTypeFromBuffer(file.buffer).catch(() => undefined);

    if (!detectedType || !ALLOWED_TYPES.has(detectedType.mime) || file.mimetype !== detectedType.mime) {
      return res.status(400).json({
        success: false,
        message: "Only JPEG, PNG, and WebP images are allowed"
      });
    }
  }

  const client = await pool.connect();
  const uploadedPublicIds: string[] = [];
  let committed = false;

  try {
    await client.query("BEGIN");

    // 5. Verify listing ownership and lock the listing
    const listingResult = await client.query(
      `SELECT id
       FROM listings
       WHERE id = $1
         AND owner_id = $2
         AND status = 'ACTIVE'
       FOR UPDATE`,
      [listingId, ownerId]
    );

    if (listingResult.rows.length === 0) {
      await client.query("ROLLBACK");

      return res.status(404).json({
        success: false,
        message: "Listing not found"
      });
    }

    // 6. Count existing images and find next position
    const imageResult = await client.query(
      `SELECT
         COUNT(*)::int AS image_count,
         COALESCE(MAX(position), -1)::int AS last_position
       FROM listing_images
       WHERE listing_id = $1`,
      [listingId]
    );

    const imageCount: number =
      imageResult.rows[0].image_count;

    const lastPosition: number =
      imageResult.rows[0].last_position;

    if (imageCount + files.length > MAX_IMAGES) {
      await client.query("ROLLBACK");

      return res.status(400).json({
        success: false,
        message: "Listing cannot have more than 5 images"
      });
    }

    const savedImages = [];

    // 7. Upload and save images one at a time
    for (const [index, file] of files.entries()) {
      const uploaded = await uploadImage(file.buffer);

      uploadedPublicIds.push(uploaded.publicId);

      const position = lastPosition + index + 1;

      const result = await client.query(
        `INSERT INTO listing_images
         (
           listing_id,
           image_url,
           cloudinary_public_id,
           position
         )
         VALUES ($1, $2, $3, $4)
         RETURNING *`,
        [
          listingId,
          uploaded.imageUrl,
          uploaded.publicId,
          position
        ]
      );

      savedImages.push(result.rows[0]);
    }

    await client.query("COMMIT");
    committed = true;

    // 8. Return successful response
    return res.status(201).json({
      success: true,
      message: "Images uploaded successfully",
      images: savedImages
    });

  } catch (error) {
    if (!committed) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        console.error("Image upload rollback failed");
      }

      // Remove uploaded Cloudinary files if DB operation fails
      for (const publicId of uploadedPublicIds) {
        try {
          await cloudinary.uploader.destroy(publicId);
        } catch (cleanupError) {
          console.error("Cloudinary listing image cleanup failed");
        }
      }
    }

    console.error("Listing image upload failed");

    return res.status(500).json({
      success: false,
      message: "Unable to upload listing images"
    });

  } finally {
    client.release();
  }
};