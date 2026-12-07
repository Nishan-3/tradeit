import { Link } from "react-router";
import { editProfilePath, myProfilePath } from "../auth/paths";
import { useAccountLogout } from "../auth/useAccountLogout";
import { useProfile } from "../auth/profileContext";
import { OwnListingsFeedback } from "../components/OwnListingsFeedback";

export function AccountSettingsPage() {
  const { state, retryProfile } = useProfile();
  const { signOut, pending, error } = useAccountLogout();
  return (
    <main id="main-content" tabIndex={-1} className="page-narrow space-y-5">
      <h1 className="page-title">Account Settings</h1>
      {state.status === "ready" ? (
        <section aria-labelledby="account-information" className="space-y-5 surface p-5 sm:p-7">
          <h2 id="account-information" className="text-lg font-bold">Account information</h2>
          <dl className="space-y-4">
            <div><dt className="text-sm font-semibold text-muted">Display name</dt><dd className="wrap-anywhere">{state.account.profile.display_name}</dd></div>
            <div><dt className="text-sm font-semibold text-muted">Sign-in email</dt><dd className="wrap-anywhere">{state.account.email}</dd></div>
          </dl>
          <div className="flex flex-wrap items-center gap-4 border-t border-line pt-4">
            <Link to={editProfilePath} className="button button-primary">Edit Profile</Link>
            <Link to={myProfilePath} className="font-semibold text-brand underline">View My Profile</Link>
          </div>
        </section>
      ) : <OwnListingsFeedback loadingMessage="Loading account information…" message={state.status === "error" ? state.message : undefined} retry={retryProfile} />}
      <section aria-labelledby="account-session" className="space-y-3 surface p-5 sm:p-7">
        <h2 id="account-session" className="text-lg font-bold">Session</h2>
        <button type="button" disabled={pending} onClick={() => void signOut()}
          className="rounded-lg border border-line px-4 py-2 font-semibold text-red-800 hover:bg-red-50 disabled:opacity-60">
          {pending ? "Logging out…" : "Log Out"}
        </button>
        {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
      </section>
    </main>
  );
}
