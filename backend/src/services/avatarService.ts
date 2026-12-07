import { randomUUID } from "node:crypto";
import type { UploadApiResponse } from "cloudinary";
import { cloudinary } from "../config/cloudinary.js";
import { pool } from "../config/db.js";
import { defaultDisplayName } from "./profileService.js";

export class AvatarUploadError extends Error {}

function avatarNamespace(userId: string) {
  return `tradeit/avatars/${userId}/`;
}

// Restrict cleanup to versioned images in this account's server-managed namespace.
function managedAvatarId(url: string, userId: string) {
  const parsed = URL.parse(url);
  if (!parsed || parsed.origin !== "https://res.cloudinary.com") return;
  const prefix = `/${cloudinary.config().cloud_name}/image/upload/`;
  if (!parsed.pathname.startsWith(prefix)) return;
  const path = parsed.pathname.slice(prefix.length).replace(/^v\d+\//, "");
  const namespace = avatarNamespace(userId);
  if (!path.startsWith(namespace)) return;
  const match = /^([a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12})\.(?:jpe?g|png|webp)$/
    .exec(path.slice(namespace.length));
  return match ? `${namespace}${match[1]}` : undefined;
}

async function deleteAvatar(publicId: string) {
  try {
    await cloudinary.uploader.destroy(publicId, { resource_type: "image", invalidate: true });
  } catch {
    console.error("Cloudinary avatar cleanup failed");
  }
}

function uploadAvatar(publicId: string, buffer: Buffer) {
  return new Promise<UploadApiResponse>((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream({
      public_id: publicId,
      resource_type: "image",
      overwrite: false,
      transformation: [{ width: 512, height: 512, crop: "limit" }]
    }, (error, result) => {
      if (error || !result) {
        reject(new AvatarUploadError("Photo upload failed. Try again."));
        return;
      }
      resolve(result);
    });
    stream.on("error", () => reject(new AvatarUploadError("Photo upload failed. Try again.")));
    stream.end(buffer);
  });
}

export async function replaceAvatar(userId: string, buffer: Buffer) {
  const publicId = `${avatarNamespace(userId)}${randomUUID()}`;
  let commitStarted = false;
  try {
    const uploaded = await uploadAvatar(publicId, buffer);
    if (uploaded.public_id !== publicId || managedAvatarId(uploaded.secure_url, userId) !== publicId) {
      throw new AvatarUploadError("Couldn’t verify the uploaded photo.");
    }

    let previousUrl: string | null = null;
    const client = await pool.connect();
    let profile;
    try {
      await client.query("BEGIN");
      // Create a row for older accounts, then serialize replacements on that row.
      await client.query(
        `INSERT INTO profiles (user_id, display_name) VALUES ($1, $2)
         ON CONFLICT (user_id) DO NOTHING`, [userId, defaultDisplayName]
      );
      const { rows: [previous] } = await client.query<{ avatar_url: string | null }>(
        "SELECT avatar_url FROM profiles WHERE user_id = $1 FOR UPDATE", [userId]
      );
      previousUrl = previous!.avatar_url;
      const result = await client.query(
        `UPDATE profiles p SET avatar_url = $2 FROM users u WHERE p.user_id = $1 AND u.id = p.user_id
         RETURNING p.user_id, p.display_name, p.bio, p.avatar_url, u.created_at AS member_since`,
        [userId, uploaded.secure_url]
      );
      profile = result.rows[0];
      commitStarted = true;
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }

    const previousId = previousUrl && managedAvatarId(previousUrl, userId);
    if (previousId && previousId !== publicId) await deleteAvatar(previousId);
    return profile;
  } catch (error) {
    // A failed commit response can be ambiguous; the new photo may still be referenced.
    if (!commitStarted) await deleteAvatar(publicId);
    throw error;
  }
}
