import { useRef, useState } from "react";
import { useNavigate } from "react-router";
import { AuthError } from "../api/auth";
import { useAuth } from "./AuthContext";

export function useAccountLogout() {
  const { logout } = useAuth();
  const navigate = useNavigate();
  const busy = useRef(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function signOut() {
    if (busy.current) return;
    busy.current = true;
    setPending(true);
    setError("");
    try {
      await logout();
      navigate("/login", { replace: true, state: { signedOut: true } });
    } catch (failure) {
      setError(failure instanceof AuthError ? failure.message : "Couldn’t log out. Try again.");
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return { signOut, pending, error };
}
