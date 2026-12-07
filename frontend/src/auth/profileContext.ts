import { createContext, useContext } from "react";
import type { OwnProfile, Profile } from "../api/profile";

export type ProfileState = { status: "loading" } | { status: "ready"; account: OwnProfile }
  | { status: "error"; message: string };

interface ProfileContextValue {
  state: ProfileState;
  retryProfile: () => void;
  setProfile: (profile: Profile) => void;
}

export const ProfileContext = createContext<ProfileContextValue | null>(null);

export function useProfile() {
  const context = useContext(ProfileContext);
  if (!context) throw new Error("useProfile must be used inside ProfileProvider");
  return context;
}
