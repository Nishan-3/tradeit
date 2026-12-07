import { useEffect, useId, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { Link } from "react-router";
import { useAuth } from "../auth/AuthContext";
import { useAccountLogout } from "../auth/useAccountLogout";
import { useProfile } from "../auth/profileContext";
import { listingManagementPath } from "../listings/paths";
import { messagesPath, accountSettingsPath, myExchangesPath, myProfilePath, myTradesPath, offersReceivedPath } from "../auth/paths";
import { ProfileAvatar } from "./ProfileAvatar";

const accountLinks = [
  ["Messages", messagesPath],
  ["View My Profile", myProfilePath],
  ["My Listings", listingManagementPath],
  ["My Trades", myTradesPath],
  ["Offers Received", offersReceivedPath],
  ["My Exchanges", myExchangesPath],
  ["Account Settings", accountSettingsPath],
] as const;

const menuItem = "block w-full rounded-lg px-3 py-2.5 text-left text-sm font-semibold text-ink hover:bg-accent";

function SignedInAccount() {
  const { signOut, pending, error } = useAccountLogout();
  const { state } = useProfile();
  const profile = state.status === "ready" ? state.account.profile : undefined;
  const name = profile?.display_name ?? "Account";
  const menuId = useId();
  const wrapper = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    panel.current?.querySelector("a")?.focus({ preventScroll: true });
    function dismiss(event: PointerEvent) {
      if (event.target instanceof Node && !wrapper.current?.contains(event.target)) setOpen(false);
    }
    document.addEventListener("pointerdown", dismiss);
    return () => document.removeEventListener("pointerdown", dismiss);
  }, [open]);

  function handleKeys(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape" && open) {
      event.preventDefault();
      setOpen(false);
      trigger.current?.focus();
      return;
    }
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    if (!open) {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        setOpen(true);
      }
      return;
    }
    const items = [...(panel.current?.querySelectorAll<HTMLElement>("a, button:not(:disabled)") ?? [])];
    if (items.length === 0) return;
    event.preventDefault();
    const index = items.findIndex((item) => item === document.activeElement);
    const next = event.key === "Home" ? 0 : event.key === "End" ? items.length - 1
      : event.key === "ArrowDown" ? (index + 1) % items.length
      : index < 0 ? items.length - 1 : (index - 1 + items.length) % items.length;
    items[next]?.focus();
  }

  return (
    <div
      ref={wrapper}
      className="relative"
      onKeyDown={handleKeys}
      onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
      }}
    >
      <button
        ref={trigger}
        type="button"
        aria-label={profile ? `Account menu for ${name}` : "Account menu"}
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((current) => !current)}
        className="flex cursor-pointer items-center gap-2 rounded-full border border-line bg-white p-1 pr-3 hover:border-brand hover:bg-accent"
      >
        <ProfileAvatar name={name} src={profile?.avatar_url} className="size-9 text-sm" />
        <span className="hidden max-w-24 truncate text-sm font-semibold xl:block">{name}</span>
        <span aria-hidden="true" className={`size-2 rotate-45 border-r-2 border-b-2 border-current ${open ? "-translate-y-0.5" : "-translate-y-1"}`} />
      </button>
      {open && (
        <div id={menuId} ref={panel} aria-label="Account options"
          className="absolute top-full right-0 z-40 mt-2 max-h-[min(75vh,32rem)] w-[min(17rem,calc(100vw-2rem))] overflow-y-auto surface p-2 shadow-lift">
          <div className="mb-1 flex items-center gap-3 border-b border-line px-3 pt-2 pb-3">
            <ProfileAvatar name={name} src={profile?.avatar_url} className="size-11 text-sm" />
            <p className="min-w-0 wrap-anywhere font-bold">{name}</p>
          </div>
          <ul>
            {accountLinks.map(([label, path]) => (
              <li key={path}><Link to={path} className={menuItem} onClick={() => setOpen(false)}>{label}</Link></li>
            ))}
          </ul>
          <div className="mt-1 border-t border-line pt-1">
            <button type="button" disabled={pending} onClick={() => void signOut()}
              className={`${menuItem} cursor-pointer text-red-800 disabled:opacity-60`}>
              {pending ? "Logging out…" : "Log Out"}
            </button>
            {error && <p role="alert" className="px-3 pb-2 text-sm text-red-800">{error}</p>}
          </div>
        </div>
      )}
    </div>
  );
}

export function AccountActions() {
  const { session, retrySession } = useAuth();
  if (session.status === "loading") return <span role="status" className="text-sm text-muted">Checking session…</span>;
  if (session.status === "error") return (
    <button type="button" onClick={retrySession} className="cursor-pointer text-sm font-semibold text-brand underline">
      Retry session check
    </button>
  );
  if (session.status === "signed-in") return <SignedInAccount key={session.userId} />;

  return (
    <div className="flex items-center gap-3 text-sm font-semibold">
      <Link to="/login" className="text-brand hover:underline">Log in</Link>
      <Link to="/register" className="rounded-lg bg-brand px-3 py-2 text-white hover:bg-ink">Register</Link>
    </div>
  );
}
