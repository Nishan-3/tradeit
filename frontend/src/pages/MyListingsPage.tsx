import { useState } from "react";
import { Link, useLocation } from "react-router";
import type { Listing } from "../../types/listing";
import { ListingError, removeListing } from "../api/listings";
import { ListingGrid } from "../components/ListingGrid";
import { OwnListingsFeedback } from "../components/OwnListingsFeedback";
import { createListingPath, editListingPath } from "../listings/paths";
import { useOwnListings } from "../listings/useOwnListings";

export function MyListingsPage() {
  const { state, retry, forgetListing } = useOwnListings();
  const { state: navigationState } = useLocation();
  const [feedback, setFeedback] = useState(() =>
    navigationState?.listingChange === "created" ? "Listing created." :
      navigationState?.listingChange === "updated" ? "Listing updated." : "",
  );
  const [error, setError] = useState("");
  const [removingId, setRemovingId] = useState<string>();

  async function confirmRemoval(listing: Listing) {
    if (removingId || !window.confirm(`Remove “${listing.title}” from the marketplace?`)) return;

    setRemovingId(listing.id);
    setError("");
    setFeedback("");
    try {
      await removeListing(listing.id);
      forgetListing(listing.id);
      setFeedback("Listing removed.");
    } catch (error) {
      setError(error instanceof ListingError ? error.message : "Couldn’t remove your listing.");
    } finally {
      setRemovingId(undefined);
    }
  }

  return (
    <main className="mx-auto max-w-6xl px-5 py-8 sm:px-8 sm:py-12">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">My listings</h1>
          <p className="mt-2 text-muted">Manage your active marketplace listings.</p>
        </div>
        <Link to={createListingPath} className="rounded-lg bg-brand px-4 py-2.5 font-semibold text-white hover:bg-ink">
          Create listing
        </Link>
      </header>
      {feedback && <p role="status" className="mb-5 rounded-lg bg-emerald-100 p-3 text-brand">{feedback}</p>}
      {error && <p role="alert" className="mb-5 rounded-lg bg-red-50 p-3 text-red-800">{error}</p>}
      {state.status !== "ready" ? (
        <OwnListingsFeedback message={state.status === "error" ? state.message : undefined} retry={retry} />
      ) : state.listings.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-line bg-white px-6 py-12 text-center">
          <h2 className="text-lg font-bold">No active listings</h2>
          <p className="mt-2 text-muted">Create a listing to offer something for sale or trade.</p>
        </div>
      ) : (
        <ListingGrid listings={state.listings} renderActions={(listing) => (
          <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-line pt-4 text-sm font-semibold">
            <Link to={editListingPath(listing.id)} aria-label={`Edit ${listing.title}`} className="rounded-lg border border-line px-3 py-2 text-brand hover:bg-emerald-50">
              Edit
            </Link>
            <button
              type="button"
              onClick={() => void confirmRemoval(listing)}
              disabled={removingId !== undefined}
              aria-label={removingId === listing.id ? `Removing ${listing.title}` : `Remove ${listing.title}`}
              className="cursor-pointer rounded-lg px-3 py-2 text-red-800 hover:bg-red-50 disabled:cursor-wait disabled:opacity-60"
            >
              {removingId === listing.id ? "Removing…" : "Remove"}
            </button>
          </div>
        )} />
      )}
    </main>
  );
}
