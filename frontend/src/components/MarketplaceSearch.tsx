import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { Icon } from "./Icon";

export function MarketplaceSearch() {
  const location = useLocation();
  const navigate = useNavigate();
  const isMarketplace = location.pathname === "/";
  const committed = isMarketplace ? new URLSearchParams(location.search).get("q") ?? "" : "";
  const [draft, setDraft] = useState<{ key: string; value: string }>();
  const value = draft?.key === location.key ? draft.value : committed;

  useEffect(() => {
    if (!isMarketplace || value.trim() === committed) return;
    const timer = window.setTimeout(() => {
      const next = new URLSearchParams(location.search);
      if (value.trim()) next.set("q", value.trim());
      else next.delete("q");
      next.delete("page");
      setDraft(undefined);
      navigate({ pathname: "/", search: next.toString() }, { replace: true, preventScrollReset: true });
    }, 300);
    return () => window.clearTimeout(timer);
  }, [committed, isMarketplace, location.search, navigate, value]);

  function search(term: string) {
    const next = new URLSearchParams(isMarketplace ? location.search : "");
    if (term.trim()) next.set("q", term.trim());
    else next.delete("q");
    next.delete("page");
    setDraft(undefined);
    if (!isMarketplace || next.toString() !== new URLSearchParams(location.search).toString()) {
      navigate({ pathname: "/", search: next.toString() }, { preventScrollReset: true });
    }
  }

  return (
    <form role="search" onSubmit={(event) => { event.preventDefault(); search(value); }}
      className="flex min-w-0 items-center gap-1 rounded-control border border-control bg-canvas px-1 focus-within:border-brand">
      <button type="submit" aria-label="Search" className="button button-quiet shrink-0 px-2.5 text-brand"><Icon name="search" /></button>
      <label className="sr-only" htmlFor="marketplace-search">Search marketplace</label>
      <input id="marketplace-search" type="search" value={value} maxLength={120} placeholder="Search the marketplace"
        className="min-w-0 flex-1 bg-transparent py-2 pr-1 text-base sm:text-sm"
        onChange={(event) => setDraft({ key: location.key, value: event.target.value })} />
      {value && <button type="button" aria-label="Clear search" className="button button-quiet shrink-0 px-2.5 text-muted"
        onClick={() => isMarketplace ? search("") : setDraft(undefined)}><Icon name="close" className="size-4" /></button>}
    </form>
  );
}
