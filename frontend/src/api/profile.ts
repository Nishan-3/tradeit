import { apiRequest } from "./request";
import type { Listing } from "../../types/listing";

export interface Profile {
  user_id: string;
  display_name: string;
  bio: string | null;
  avatar_url: string | null;
  member_since: string;
}

export interface OwnProfile {
  profile: Profile;
  email: string;
}

export type ProfileInput = { displayName: string; bio: string };
type ProfileErrors = Partial<Record<keyof ProfileInput, string[]>>;

export class ProfileError extends Error {
  readonly status: number;
  readonly fields: ProfileErrors;

  constructor(status: number, message: string, fields: ProfileErrors = {}) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}

async function requestProfile<T>(url: string, options?: RequestInit) {
  const response = await apiRequest(url, { ...options, credentials: "include", cache: "no-store" });
  const body: (T & { success: true }) | { success: false; message: string; errors?: ProfileErrors } | null =
    await response.json().catch(() => null);
  if (response.ok && body?.success === true) return body;
  const failure = body?.success === false ? body : undefined;
  throw new ProfileError(
    response.status,
    response.status === 401 ? "Your session expired. Log in to continue." : failure?.message ?? "Couldn’t load or save the profile.",
    failure?.errors,
  );
}

export function getOwnProfile(signal: AbortSignal) {
  return requestProfile<OwnProfile>("/api/profile/me", { signal });
}

export function getPublicProfile(userId: string, signal: AbortSignal) {
  return requestProfile<{ profile: Profile; listings: Listing[] }>(`/api/profiles/${encodeURIComponent(userId)}`, { signal });
}

export async function saveProfile(input: ProfileInput) {
  const { profile } = await requestProfile<{ profile: Profile }>("/api/profile/me", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  });
  return profile;
}

export async function saveAvatar(file: File) {
  const body = new FormData();
  body.append("avatar", file);
  const { profile } = await requestProfile<{ profile: Profile }>("/api/profile/me/avatar", { method: "POST", body });
  return profile;
}
