import { pool } from "../config/db.js";
import type { UpdateProfileInput } from "../schemas/profileSchema.js";

export const defaultDisplayName = "TradeIt member";

interface Profile {
  user_id: string;
  display_name: string;
  bio: string | null;
  avatar_url: string | null;
  member_since: Date;
}

const profileFields = `u.id AS user_id, COALESCE(p.display_name, '${defaultDisplayName}') AS display_name,
                       p.bio, p.avatar_url, u.created_at AS member_since`;

export async function getPublicProfile(userId: string) {
  const { rows: [profile] } = await pool.query<Profile>(
    `SELECT ${profileFields} FROM users u LEFT JOIN profiles p ON p.user_id = u.id WHERE u.id = $1`,
    [userId]
  );
  return profile;
}

export async function getOwnProfile(userId: string) {
  const { rows: [row] } = await pool.query<Profile & { email: string }>(
    `SELECT ${profileFields}, u.email FROM users u LEFT JOIN profiles p ON p.user_id = u.id WHERE u.id = $1`,
    [userId]
  );
  if (!row) return;
  const { email, ...profile } = row;
  return { profile, email };
}

export async function updateOwnProfile(userId: string, input: UpdateProfileInput) {
  const { rows: [profile] } = await pool.query<Profile>(
    `WITH saved AS (
       INSERT INTO profiles (user_id, display_name, bio)
       SELECT id, COALESCE($2, $5), $3 FROM users WHERE id = $1
       ON CONFLICT (user_id) DO UPDATE SET
         display_name = COALESCE($2, profiles.display_name),
         bio = CASE WHEN $4 THEN EXCLUDED.bio ELSE profiles.bio END
       RETURNING user_id, display_name, bio, avatar_url
     )
     SELECT saved.*, users.created_at AS member_since FROM saved JOIN users ON users.id = saved.user_id`,
    [userId, input.displayName ?? null, input.bio || null, input.bio !== undefined, defaultDisplayName]
  );
  return profile;
}
