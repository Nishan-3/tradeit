import { useEffect, useState } from "react";
import { fetchListings } from "../api/listings";
import { ListingGrid } from "../components/ListingGrid";
import type { Listing } from "../../types/listing";

type MarketplaceState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; listings: Listing[] };

export function MarketplacePage() {
  const [state, setState] = useState<MarketplaceState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();

    fetchListings(controller.signal).then(
      (listings) => {
        if (!controller.signal.aborted) setState({ status: "ready", listings });
      },
      () => {
        if (!controller.signal.aborted) setState({ status: "error" });
      },
    );

    return () => controller.abort();
  }, [attempt]);

  return (
    <main className="mx-auto max-w-6xl px-5 pb-16 pt-7 sm:px-8 sm:pt-10">
      <section className="marketplace-hero rounded-3xl bg-ink px-6 py-10 text-white sm:px-12 sm:py-15">
        <p className="mb-4 text-sm font-semibold text-lime-200">Student marketplace</p>
        <h1 className="max-w-xl text-4xl leading-tight font-extrabold tracking-tight sm:text-6xl">
          Shop and swap on campus.
        </h1>
        <p className="mt-4 max-w-md text-lg leading-relaxed text-emerald-50">
          Browse what fellow students are selling or open to trading.
        </p>
      </section>

      <section id="listings" aria-labelledby="listings-heading" className="mt-9 scroll-mt-5 sm:mt-12">
        <div className="mb-5 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
          <h2 id="listings-heading" className="text-2xl font-bold tracking-tight sm:text-3xl">Latest listings</h2>
          {state.status === "ready" && (
            <p className="text-sm text-muted">{state.listings.length} {state.listings.length === 1 ? "listing" : "listings"}</p>
          )}
        </div>

        {state.status === "loading" && (
          <div role="status" className="rounded-2xl border border-line bg-white px-6 py-12 text-center text-muted">
            Loading listings…
          </div>
        )}

        {state.status === "error" && (
          <div className="rounded-2xl border border-line bg-white px-6 py-12 text-center">
            <div role="alert">
              <h3 className="text-lg font-bold">Couldn’t load listings</h3>
              <p className="mt-2 text-muted">Try again to refresh the marketplace.</p>
            </div>
            <button
              type="button"
              className="mt-5 cursor-pointer rounded-lg bg-brand px-4 py-2.5 font-semibold text-white hover:bg-ink"
              onClick={() => {
                setState({ status: "loading" });
                setAttempt((previous) => previous + 1);
              }}
            >
              Try again
            </button>
          </div>
        )}

        {state.status === "ready" && (state.listings.length ? (
          <ListingGrid listings={state.listings} />
        ) : (
          <div role="status" className="rounded-2xl border border-dashed border-line bg-white px-6 py-12 text-center">
            <h3 className="text-lg font-bold">No active listings yet</h3>
            <p className="mt-2 text-muted">Check back for items from fellow students.</p>
          </div>
        ))}
      </section>
    </main>
  );
}
