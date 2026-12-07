import { matchPath, Navigate, Outlet, useLocation } from "react-router";
import { useAuth } from "./AuthContext";
import { messagesRoute, accountSettingsPath, editProfilePath, myExchangesPath, myProfilePath, myTradesPath, offersReceivedPath } from "./paths";

import { createListingPath, editListingRoute, listingDetailRoute, listingManagementPath } from "../listings/paths";

export function accountDestination(state: unknown) {
  if (!state || typeof state !== "object" || !("returnTo" in state) || typeof state.returnTo !== "string") {
    return "/";
  }

  const path = state.returnTo;
  return matchPath(messagesRoute, path) || path === myProfilePath || path === editProfilePath || path === accountSettingsPath || path === myTradesPath || path === myExchangesPath || path === offersReceivedPath || path === listingManagementPath || path === createListingPath ||
    matchPath(editListingRoute, path) || matchPath(listingDetailRoute, path)
    ? path : "/";
}

function SessionFeedback() {
  const { session, retrySession } = useAuth();

  return (
    <main id="main-content" tabIndex={-1} className="page-shell">
      {session.status === "loading" ? (
        <p role="status" className="text-muted">Checking your session…</p>
      ) : (
        <div className="rounded-2xl border border-line bg-white p-6">
          <p role="alert">Couldn’t check your session.</p>
          <button type="button" onClick={retrySession} className="mt-3 cursor-pointer font-semibold text-brand underline">
            Try again
          </button>
        </div>
      )}
    </main>
  );
}

export function ProtectedRoute() {
  const { session } = useAuth();
  const { pathname } = useLocation();

  if (session.status === "signed-in") return <Outlet />;
  if (session.status === "signed-out") {
    return <Navigate to="/login" replace state={session.signedOut ? { signedOut: true } : { returnTo: pathname }} />;
  }
  return <SessionFeedback />;
}

export function GuestRoute() {
  const { session } = useAuth();
  const { state } = useLocation();

  if (session.status === "signed-out") return <Outlet />;
  if (session.status === "signed-in") return <Navigate to={accountDestination(state)} replace />;
  return <SessionFeedback />;
}
