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
    <main id="main-content" tabIndex={-1} className="page-shell">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="page-title">My listings</h1>
          <p className="mt-2 text-muted">Manage your active marketplace listings.</p>
        </div>
        <Link to={createListingPath} className="button button-primary">
          Create listing
        </Link>
      </header>
      {feedback && <p role="status" className="mb-5 notice-success">{feedback}</p>}
      {error && <p role="alert" className="mb-5 notice-error">{error}</p>}
      {state.status !== "ready" ? (
        <OwnListingsFeedback message={state.status === "error" ? state.message : undefined} retry={retry} />
      ) : state.listings.length === 0 ? (
        <div className="empty-panel px-6 py-12 text-center">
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
