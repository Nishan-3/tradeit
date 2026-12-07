import { useEffect, useState } from "react";
import { Link, useLocation, useParams } from "react-router";
import type { ReactNode } from "react";
import type { Listing } from "../../types/listing";
import { getPublicProfile, ProfileError } from "../api/profile";
import type { Profile } from "../api/profile";
import { editProfilePath } from "../auth/paths";
import { useProfile } from "../auth/profileContext";
import { useOwnListings } from "../listings/useOwnListings";
import { OwnListingsFeedback } from "../components/OwnListingsFeedback";
import { ProfileAvatar } from "../components/ProfileAvatar";
import { ListingGrid } from "../components/ListingGrid";

const memberDate = new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric", timeZone: "UTC" });

function ProfileHeader({ profile, action }: { profile: Profile; action?: ReactNode }) {
  return (
    <header className="surface">
      <div className="marketplace-hero h-24 rounded-t-panel sm:h-32" />
      <div className="relative -mt-7 space-y-4 px-5 pb-6 sm:-mt-10 sm:px-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <ProfileAvatar name={profile.display_name} src={profile.avatar_url}
            className="size-20 border-4 border-white text-2xl sm:size-24 sm:text-3xl" />
          {action}
        </div>
        <div className="space-y-2">
          <h1 className="wrap-anywhere page-title">{profile.display_name}</h1>
          <p className="text-sm text-muted">Member since <time dateTime={profile.member_since}>{memberDate.format(new Date(profile.member_since))}</time></p>
          {profile.bio && <p className="max-w-prose whitespace-pre-wrap wrap-anywhere leading-relaxed">{profile.bio}</p>}
        </div>
      </div>
    </header>
  );
}

function ProfileListings({ listings, own }: { listings: Listing[]; own?: boolean }) {
  if (listings.length) return <ListingGrid listings={listings} />;
  return <p className="empty-panel p-6 text-center text-muted">
    {own ? "You don’t have any active listings yet." : "This member has no active listings."}
  </p>;
}

export function MyProfilePage() {
  const { state, retryProfile } = useProfile();
  const listings = useOwnListings();
  const { state: navigationState } = useLocation();

  return (
    <main id="main-content" tabIndex={-1} className="page-shell space-y-5">
      {navigationState?.profileSaved === true && <p role="status" className="notice-success">Profile saved.</p>}
      {state.status === "ready" ? (
        <ProfileHeader profile={state.account.profile} action={
          <Link to={editProfilePath} className="button button-primary">Edit Profile</Link>
        } />
      ) : <OwnListingsFeedback message={state.status === "error" ? state.message : undefined} retry={retryProfile} loadingMessage="Loading your profile…" />}
      <section aria-labelledby="active-listings" className="space-y-4">
        <h2 id="active-listings" className="text-xl font-bold">My active listings</h2>
        {listings.state.status === "ready"
          ? <ProfileListings listings={listings.state.listings} own />
          : <OwnListingsFeedback message={listings.state.status === "error" ? listings.state.message : undefined} retry={listings.retry} />}
      </section>
    </main>
  );
}

function PublicProfile({ id }: { id: string }) {
  const [data, setData] = useState<{ profile: Profile; listings: Listing[] }>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    getPublicProfile(id, controller.signal).then(
      (result) => { if (!controller.signal.aborted) setData(result); },
      (failure: unknown) => {
        if (!controller.signal.aborted) setError(failure instanceof ProfileError ? failure.message : "Couldn’t load this profile.");
      },
    );
    return () => controller.abort();
  }, [id, attempt]);

  if (!data) return <OwnListingsFeedback loadingMessage="Loading seller profile…" message={error || undefined} retry={() => {
    setError("");
    setAttempt((value) => value + 1);
  }} />;

  return (
    <>
      <ProfileHeader profile={data.profile} />
      <section aria-labelledby="public-listings" className="space-y-4">
        <h2 id="public-listings" className="text-xl font-bold">Active listings</h2>
        <ProfileListings listings={data.listings} />
      </section>
    </>
  );
}

export function PublicProfilePage() {
  const { userId } = useParams();
  return (
    <main id="main-content" tabIndex={-1} className="page-shell space-y-5">
      <Link to="/" className="inline-block text-sm font-semibold text-brand hover:underline">Back to marketplace</Link>
      {userId && <PublicProfile key={userId} id={userId} />}
    </main>
  );
}
