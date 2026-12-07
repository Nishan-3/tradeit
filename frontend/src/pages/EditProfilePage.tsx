import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import { ProfileError, saveAvatar, saveProfile } from "../api/profile";
import type { Profile, ProfileInput } from "../api/profile";
import { useAuth } from "../auth/AuthContext";
import { myProfilePath } from "../auth/paths";
import { useProfile } from "../auth/profileContext";
import { OwnListingsFeedback } from "../components/OwnListingsFeedback";
import { ProfileAvatar } from "../components/ProfileAvatar";

const inputStyle = "field w-full";

function EditProfileForm({ profile }: { profile: Profile }) {
  const { setProfile } = useProfile();
  const { retrySession } = useAuth();
  const navigate = useNavigate();
  const [displayName, setDisplayName] = useState(profile.display_name);
  const [bio, setBio] = useState(profile.bio ?? "");
  const [photo, setPhoto] = useState<{ file: File; url: string }>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [photoError, setPhotoError] = useState("");
  const [fields, setFields] = useState<Partial<Record<keyof ProfileInput, string[]>>>({});
  const submitting = useRef(false);

  useEffect(() => {
    if (!photo) return;
    return () => URL.revokeObjectURL(photo.url);
  }, [photo]);

  function selectPhoto(selected?: File) {
    setPhoto(undefined);
    setPhotoError("");
    if (!selected) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(selected.type) || selected.size > 5 * 1024 * 1024) {
      setPhotoError("Choose a JPEG, PNG, or WebP photo up to 5 MB.");
      return;
    }
    setPhoto({ file: selected, url: URL.createObjectURL(selected) });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || photoError) return;
    submitting.current = true;
    setPending(true);
    setError("");
    setFields({});
    let detailsSaved = false;
    try {
      if (displayName.trim() !== profile.display_name || bio.trim() !== (profile.bio ?? "")) {
        setProfile(await saveProfile({ displayName, bio }));
        detailsSaved = true;
      }
      if (photo) setProfile(await saveAvatar(photo.file));
      navigate(myProfilePath, { state: { profileSaved: true } });
    } catch (failure) {
      if (failure instanceof ProfileError && failure.status === 401) retrySession();
      if (failure instanceof ProfileError) setFields(failure.fields);
      const message = failure instanceof ProfileError ? failure.message : "Couldn’t save your profile. Try again.";
      setError(detailsSaved ? `Your profile details were saved. ${message}` : message);
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  return (
    <form onSubmit={submit} aria-busy={pending} className="space-y-5 surface p-5 sm:p-7">
      {error && <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p>}
      <fieldset disabled={pending} className="grid gap-5">
        <div className="flex flex-wrap items-center gap-4">
          <ProfileAvatar name={displayName} src={photo?.url ?? profile.avatar_url} className="size-20 text-2xl" />
          <div className="min-w-0 space-y-1">
            <label htmlFor="profile-photo" className="block font-semibold">Profile photo</label>
            <input type="file" id="profile-photo" accept="image/jpeg,image/png,image/webp" aria-describedby="photo-help"
              className="max-w-full text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-emerald-50 file:px-3 file:py-2 file:font-semibold file:text-brand"
              onChange={(event) => {
                selectPhoto(event.target.files?.[0]);
                event.currentTarget.value = "";
              }} />
            <p id="photo-help" className="text-sm text-muted">JPEG, PNG, or WebP. Up to 5 MB.</p>
            {photo && <p role="status" className="wrap-anywhere text-sm">Previewing {photo.file.name}</p>}
            {photoError && <p role="alert" className="text-sm text-red-800">{photoError}</p>}
            {(photo || photoError) && <button type="button" onClick={() => selectPhoto()} className="text-sm font-semibold text-brand underline">Clear photo selection</button>}
          </div>
        </div>
        <div className="space-y-1">
          <label htmlFor="profile-name" className="block font-semibold">Display name</label>
          <input id="profile-name" required minLength={2} maxLength={100} autoComplete="nickname" value={displayName}
            onChange={(event) => setDisplayName(event.target.value)} aria-invalid={Boolean(fields.displayName)}
            aria-describedby={fields.displayName ? "profile-name-error" : undefined} className={inputStyle} />
          {fields.displayName && <p id="profile-name-error" className="text-sm text-red-800">{fields.displayName.join(" ")}</p>}
        </div>
        <div className="space-y-1">
          <label htmlFor="profile-bio" className="block font-semibold">Bio</label>
          <textarea id="profile-bio" rows={4} maxLength={500} value={bio} onChange={(event) => setBio(event.target.value)}
            aria-invalid={Boolean(fields.bio)} aria-describedby="bio-help" className={inputStyle} />
          <p id="bio-help" className="text-sm text-muted">{fields.bio?.join(" ") ?? `${bio.length}/500 characters`}</p>
        </div>
      </fieldset>
      <div className="flex flex-wrap items-center gap-4 border-t border-line pt-4">
        <button type="submit" disabled={pending || Boolean(photoError)} className="button button-primary disabled:opacity-60">
          {pending ? "Saving…" : "Save changes"}
        </button>
        {pending ? <span className="text-sm text-muted" role="status">Saving your profile…</span>
          : <Link to={myProfilePath} className="font-semibold text-brand underline">Cancel</Link>}
      </div>
    </form>
  );
}

export function EditProfilePage() {
  const { state, retryProfile } = useProfile();
  return (
    <main id="main-content" tabIndex={-1} className="page-narrow space-y-5">
      <h1 className="page-title">Edit Profile</h1>
      {state.status === "ready" ? <EditProfileForm key={state.account.profile.user_id} profile={state.account.profile} />
        : <OwnListingsFeedback loadingMessage="Loading your profile…" message={state.status === "error" ? state.message : undefined} retry={retryProfile} />}
    </main>
  );
}
