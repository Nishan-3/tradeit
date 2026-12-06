import { useState } from "react";
import { Link, useNavigate } from "react-router";
import { AuthError } from "../api/auth";
import { useAuth } from "../auth/AuthContext";
import { listingManagementPath } from "../listings/paths";
import { myExchangesPath, myTradesPath, offersReceivedPath } from "../auth/paths";

export function AccountActions() {
  const { session, logout, retrySession } = useAuth();
  const navigate = useNavigate();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function signOut() {
    if (pending) return;
    setPending(true);
    setError("");
    try {
      await logout();
      navigate("/login", { replace: true, state: { signedOut: true } });
    } catch (error) {
      setError(error instanceof AuthError ? error.message : "Couldn’t log out. Please try again.");
    } finally {
      setPending(false);
    }
  }

  if (session.status === "loading") {
    return <span role="status" className="text-sm text-muted">Checking session…</span>;
  }

  if (session.status === "error") {
    return (
      <button type="button" onClick={retrySession} className="cursor-pointer text-sm font-semibold text-brand underline">
        Retry session check
      </button>
    );
  }

  if (session.status === "signed-out") {
    return (
      <div className="flex items-center gap-3 text-sm font-semibold">
        <Link to="/login" className="text-brand hover:underline">Log in</Link>
        <Link to="/register" className="rounded-lg bg-brand px-3 py-2 text-white hover:bg-ink">Register</Link>
      </div>
    );
  }

  return (
    <>
      <div className="flex flex-wrap items-center gap-3 text-sm font-semibold">
        <Link to={myTradesPath} className="text-brand hover:underline">My Trades</Link>
        <Link to={myExchangesPath} className="text-brand hover:underline">My Exchanges</Link>
        <Link to={offersReceivedPath} className="text-brand hover:underline">Offers Received</Link>
        <Link to={listingManagementPath} className="text-brand hover:underline">My listings</Link>
        <button
          type="button"
          disabled={pending}
          onClick={signOut}
          className="cursor-pointer rounded-lg border border-line px-3 py-2 text-brand hover:bg-emerald-50 disabled:cursor-wait"
        >
          {pending ? "Logging out…" : "Log out"}
        </button>
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-red-800">{error}</p>}
    </>
  );
}
