import { useEffect, useState } from "react";
import { useSearchParams } from "react-router";
import { fetchMarketplaceListings, ListingError } from "../api/listings";
import { ListingGrid, ListingGridSkeleton } from "../components/ListingGrid";
import { MarketplaceFilters } from "../components/MarketplaceFilters";
import { marketplaceKeys } from "../listings/marketplaceParams";
import type { MarketplaceUpdate } from "../listings/marketplaceParams";
import type { MarketplaceListingsResponse } from "../../types/listing";

type MarketplaceResult = { status: "error"; message: string } | { status: "ready"; data: MarketplaceListingsResponse };

export function MarketplacePage() {
  const [params, setParams] = useSearchParams();
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ query: string; attempt: number; value: MarketplaceResult }>();

  const activeParams = new URLSearchParams();
  for (const key of marketplaceKeys) {
    for (const value of params.getAll(key)) activeParams.append(key, value);
  }
  const query = activeParams.toString();
  const committedSearch = params.get("q") ?? "";
  const state = result?.query === query && result.attempt === attempt ? result.value : undefined;

  useEffect(() => {
    const controller = new AbortController();
    fetchMarketplaceListings(query, controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setResult({ query, attempt, value: { status: "ready", data } });
      },
      (failure: unknown) => {
        if (!controller.signal.aborted) setResult({
          query, attempt,
          value: { status: "error", message: failure instanceof ListingError ? failure.message : "Couldn’t load listings." },
        });
      },
    );
    return () => controller.abort();
  }, [query, attempt]);

  function updateFilters(update: MarketplaceUpdate, replace = false) {
    const next = new URLSearchParams(params);
    next.delete("page");
    for (const [key, value] of Object.entries(update)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    if (next.toString() !== params.toString()) setParams(next, { replace });
  }

  function clearAll() {
    setParams(new URLSearchParams());
  }

  const data = state?.status === "ready" ? state.data : undefined;
  const matching = data?.pagination.total;
  const hasFilters = Boolean(committedSearch || params.get("minPrice") || params.get("maxPrice") ||
    (params.get("type") && params.get("type") !== "ALL"));

  return (
    <main id="main-content" tabIndex={-1} className="page-shell">
      <header className="marketplace-hero rounded-panel border border-line px-5 py-5 sm:px-8 sm:py-6 lg:px-10 lg:py-7">
        <h1 className="text-[clamp(1.625rem,7.5vw,2rem)] leading-tight font-bold tracking-tight text-ink sm:text-4xl lg:text-5xl">Buy it. Sell it. Trade it.</h1>
        <p className="mt-2 text-base leading-relaxed text-muted sm:text-lg">Your campus marketplace, made simple.</p>
      </header>

      <section id="listings" aria-labelledby="listings-heading" className="mt-8 space-y-5 sm:mt-10">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
          <h2 id="listings-heading" className="text-2xl font-bold tracking-tight sm:text-3xl">Available listings</h2>
          {matching !== undefined && <p role="status" className="text-sm font-medium text-muted">{matching} {matching === 1 ? "result" : "results"}</p>}
        </div>
        <MarketplaceFilters params={params} onUpdate={updateFilters} />

        {!state && <ListingGridSkeleton />}
        {state?.status === "error" && (
          <div className="surface space-y-4 px-6 py-10 text-center">
            <p role="alert">{state.message}</p>
            <button type="button" onClick={() => setAttempt((value) => value + 1)}
              className="button button-primary">Try again</button>
            {query && <button type="button" onClick={clearAll} className="ml-3 cursor-pointer font-semibold text-brand underline">Reset search and filters</button>}
          </div>
        )}

        {data && (data.listings.length ? <ListingGrid listings={data.listings} /> : (
          <div className="empty-panel space-y-3">
            <h3 className="text-lg font-bold">{matching ? "This page has no results" : hasFilters ? "No matching listings" : "No active listings yet"}</h3>
            {matching ? <button type="button" onClick={() => updateFilters({ page: "" })} className="cursor-pointer font-semibold text-brand underline">Go to first page</button>
              : hasFilters ? <button type="button" onClick={clearAll} className="cursor-pointer font-semibold text-brand underline">Reset search and filters</button>
              : <p className="text-muted">Check back for items from fellow students.</p>}
          </div>
        ))}

        {data && data.pagination.totalPages > 1 && data.pagination.page <= data.pagination.totalPages && (
          <nav aria-label="Marketplace pagination" className="flex flex-wrap items-center justify-center gap-3">
            <button type="button" disabled={data.pagination.page <= 1}
              onClick={() => updateFilters({ page: data.pagination.page === 2 ? "" : String(data.pagination.page - 1) })}
              className="button button-secondary">Previous</button>
            <p className="text-sm text-muted">Page {data.pagination.page} of {data.pagination.totalPages}</p>
            <button type="button" disabled={data.pagination.page >= Math.min(data.pagination.totalPages, 10_000)}
              onClick={() => updateFilters({ page: String(data.pagination.page + 1) })}
              className="button button-secondary">Next</button>
          </nav>
        )}
      </section>
    </main>
  );
}
