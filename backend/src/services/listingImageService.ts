import { cloudinary } from "../config/cloudinary.js";
import type { UploadApiResponse } from "cloudinary";
import { pool } from "../config/db.js";

export async function uploadImage(
  buffer: Buffer
): Promise<{ imageUrl: string; publicId: string }> {

  return new Promise((resolve, reject) => {

    const uploadStream = cloudinary.uploader.upload_stream(
      {
        folder: "tradeit/listings",
        resource_type: "image"
      },
      (error, result) => {

        if (error) {
          return reject(error);
        }

        if (!result) {
          return reject(new Error("Cloudinary upload failed"));
        }

        resolve({
          imageUrl: result.secure_url,
          publicId: result.public_id
        });
      }
    );

    uploadStream.end(buffer);
  });
}



// Add this below uploadImage()
export async function saveListingImage(
  listingId: string,
  imageUrl: string,
  publicId: string,
  position: number
) {
  const result = await pool.query(
    `INSERT INTO listing_images
     (listing_id, image_url, cloudinary_public_id, position)
     VALUES ($1, $2, $3, $4)
     RETURNING *`,
    [listingId, imageUrl, publicId, position]
  );

  return result.rows[0];
}