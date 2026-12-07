import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { getOwnProfile, ProfileError } from "../api/profile";
import type { Profile } from "../api/profile";
import { useAuth } from "./AuthContext";
import { ProfileContext } from "./profileContext";
import type { ProfileState } from "./profileContext";

export function ProfileProvider({ children }: { children: ReactNode }) {
  const { session, retrySession } = useAuth();
  const userId = session.status === "signed-in" ? session.userId : undefined;
  const [result, setResult] = useState<{ userId: string; state: ProfileState }>();
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!userId) return;
    const controller = new AbortController();
    getOwnProfile(controller.signal).then(
      (account) => {
        if (!controller.signal.aborted) setResult({ userId, state: { status: "ready", account } });
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        if (error instanceof ProfileError && error.status === 401) retrySession();
        setResult({
          userId,
          state: { status: "error", message: error instanceof ProfileError ? error.message : "Couldn’t load your profile." },
        });
      },
    );
    return () => controller.abort();
  }, [userId, attempt, retrySession]);

  function retryProfile() {
    setResult(undefined);
    setAttempt((current) => current + 1);
  }

  function setProfile(profile: Profile) {
    setResult((current) => current?.userId === profile.user_id && current.state.status === "ready"
      ? { ...current, state: { status: "ready", account: { ...current.state.account, profile } } }
      : current);
  }

  const state = result && result.userId === userId ? result.state : { status: "loading" as const };
  return <ProfileContext.Provider value={{ state, retryProfile, setProfile }}>{children}</ProfileContext.Provider>;
}
