import { Icon } from "./Icon";
import { useState } from "react";
import type { FormEvent } from "react";

import type { MarketplaceUpdate } from "../listings/marketplaceParams";

const inputStyle = "field w-full text-ink";

function PriceRange({ minPrice, maxPrice, onApply }: {
  minPrice: string;
  maxPrice: string;
  onApply: (filters: MarketplaceUpdate) => void;
}) {
  const [minimum, setMinimum] = useState(minPrice);
  const [maximum, setMaximum] = useState(maxPrice);
  const [error, setError] = useState("");

  function apply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const min = minimum.trim();
    const max = maximum.trim();
    const priceFormat = /^\d{1,10}(\.\d{1,2})?$/;
    if ((min && !priceFormat.test(min)) || (max && !priceFormat.test(max))) {
      setError("Enter nonnegative prices with up to two decimal places.");
    } else if (min && max && Number(min) > Number(max)) {
      setError("Maximum price must be at least the minimum price.");
    } else {
      setError("");
      onApply({ minPrice: min, maxPrice: max });
    }
  }

  return (
    <form onSubmit={apply} className="grid min-w-0 gap-2">
      <div className="grid grid-cols-2 gap-3">
        <label htmlFor="minimum-price" className="min-w-0 text-sm font-semibold">
          Min price ($)
          <input id="minimum-price" inputMode="decimal" value={minimum} maxLength={13}
            aria-describedby="price-help" aria-invalid={Boolean(error)} className={`${inputStyle} mt-1`}
            onChange={(event) => { setMinimum(event.target.value); setError(""); }} />
        </label>
        <label htmlFor="maximum-price" className="min-w-0 text-sm font-semibold">
          Max price ($)
          <input id="maximum-price" inputMode="decimal" value={maximum} maxLength={13}
            aria-describedby="price-help" aria-invalid={Boolean(error)} className={`${inputStyle} mt-1`}
            onChange={(event) => { setMaximum(event.target.value); setError(""); }} />
        </label>
      </div>
      <p id="price-help" className={`text-sm ${error ? "text-red-800" : "text-muted"}`} role={error ? "alert" : undefined}>
        {error || "Price filters show only listings with a price."}
      </p>
      <button type="submit" className="button button-primary w-fit">
        Apply price range
      </button>
    </form>
  );
}

export function MarketplaceFilters({ params, onUpdate }: { params: URLSearchParams; onUpdate: (filters: MarketplaceUpdate) => void }) {
  const type = params.get("type") ?? "";
  const min = params.get("minPrice") ?? "";
  const max = params.get("maxPrice") ?? "";
  const sort = params.get("sort") ?? "";
  const active = Number(Boolean(type && type !== "ALL")) + Number(Boolean(min || max));
  const hasFilters = Boolean(active || (sort && sort !== "newest"));
  const [priceFormRevision, setPriceFormRevision] = useState(0);
  const [open, setOpen] = useState(false);

  return (
    <div className="surface p-3">
      <div className="flex flex-wrap items-center gap-2.5">
        <button type="button" className="button button-secondary"
          aria-expanded={open} aria-controls="marketplace-filter-panel" onClick={() => setOpen((value) => !value)}>
          <Icon name="sliders" className="size-4" /> Filters{active ? ` (${active})` : ""}
        </button>
        {hasFilters && <button type="button" className="button button-quiet"
          onClick={() => { setPriceFormRevision((value) => value + 1); onUpdate({ type: "", minPrice: "", maxPrice: "", sort: "" }); }}>
          Clear filters
        </button>}
        <div className="ml-auto flex max-w-full items-center gap-2">
          <label htmlFor="marketplace-sort" className="sr-only text-sm font-semibold text-muted sm:not-sr-only">Sort by</label>
          <select id="marketplace-sort" value={sort === "newest" ? "" : sort} onChange={(event) => onUpdate({ sort: event.target.value })}
            className="field max-w-full text-sm">
            <option value="">Newest</option>
            <option value="oldest">Oldest</option>
            <option value="priceAsc">Price low to high</option>
            <option value="priceDesc">Price high to low</option>
          </select>
        </div>
      </div>
      <div id="marketplace-filter-panel" hidden={!open} className={open ? "mt-3 grid gap-4 border-t border-line pt-3 sm:grid-cols-[minmax(9rem,1fr)_2fr]" : ""}>
        <div className="min-w-0">
          <label htmlFor="marketplace-type" className="block text-sm font-semibold">Listing type</label>
          <select id="marketplace-type" value={type === "ALL" ? "" : type} onChange={(event) => onUpdate({ type: event.target.value })}
            className={`${inputStyle} mt-1 block`}>
            <option value="">All types</option>
            <option value="SELL">Sell</option>
            <option value="TRADE">Trade</option>
            <option value="BOTH">Sell or trade</option>
          </select>
        </div>
        <PriceRange key={JSON.stringify([min, max, priceFormRevision])} minPrice={min} maxPrice={max} onApply={onUpdate} />
      </div>
    </div>
  );
}
