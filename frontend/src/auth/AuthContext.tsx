import { createContext, useContext, useEffect, useState } from "react";
import type { ReactNode } from "react";
import { AuthError, getSessionUserId, loginAccount, logoutAccount } from "../api/auth";
import type { LoginInput } from "../api/auth";

type Session =
  | { status: "loading" | "error" }
  | { status: "signed-out"; signedOut?: boolean }
  | { status: "signed-in"; userId: string };

interface AuthContextValue {
  session: Session;
  login: (input: LoginInput) => Promise<void>;
  logout: () => Promise<void>;
  retrySession: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    getSessionUserId(controller.signal).then(
      (userId) => {
        if (!controller.signal.aborted) {
          setSession(userId ? { status: "signed-in", userId } : { status: "signed-out" });
        }
      },
      () => {
        if (!controller.signal.aborted) setSession({ status: "error" });
      },
    );
    return () => controller.abort();
  }, [attempt]);

  async function login(input: LoginInput) {
    await loginAccount(input);
    const userId = await getSessionUserId();
    if (!userId) throw new AuthError("Couldn’t start your session. Check that cookies are enabled and try again.");
    setSession({ status: "signed-in", userId });
  }

  async function logout() {
    await logoutAccount();
    setSession({ status: "signed-out", signedOut: true });
  }

  function retrySession() {
    setSession({ status: "loading" });
    setAttempt((previous) => previous + 1);
  }

  return (
    <AuthContext.Provider value={{ session, login, logout, retrySession }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error("useAuth must be used inside AuthProvider");
  return auth;
}
