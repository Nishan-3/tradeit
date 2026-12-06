import { useEffect, useState } from "react";
import { getPurchaseExchanges, PurchaseExchangeError } from "../api/purchaseExchanges";
import type { PurchaseExchange } from "../api/purchaseExchanges";
import { useAuth } from "../auth/AuthContext";
import { ListingPhoto } from "../components/ListingPhoto";
import { PurchaseHandoff } from "../components/PurchaseHandoff";

const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

const statusLabels: Record<PurchaseExchange["status"], string> = {
  PENDING: "Pending",
  IN_PROGRESS: "In progress",
  VERIFIED: "Verified",
  DISPUTED: "Disputed",
  CANCELLED: "Cancelled",
};

export function MyExchangesPage() {
  const { retrySession } = useAuth();
  const [exchanges, setExchanges] = useState<PurchaseExchange[]>();
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    getPurchaseExchanges(controller.signal).then(
      (data) => {
        if (controller.signal.aborted) return;
        setExchanges(data);
        setLoading(false);
      },
      (failure: unknown) => {
        if (controller.signal.aborted) return;
        if (failure instanceof PurchaseExchangeError && failure.status === 401) retrySession();
        setError(failure instanceof PurchaseExchangeError ? failure.message : "Couldn’t load your exchanges.");
        setLoading(false);
      },
    );
    return () => controller.abort();
  }, [refresh, retrySession]);

  function refreshExchanges() {
    setError("");
    setLoading(true);
    setRefresh((current) => current + 1);
  }

  function updateExchange(updated: PurchaseExchange) {
    setExchanges((current) => current?.map((exchange) => exchange.id === updated.id ? updated : exchange));
    refreshExchanges();
  }

  return (
    <main className="mx-auto max-w-6xl px-5 py-8 sm:px-8 sm:py-12">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">My Exchanges</h1>
        <button type="button" onClick={refreshExchanges} disabled={loading} className="cursor-pointer rounded-lg border border-line px-3 py-2 font-semibold text-brand disabled:opacity-60">
          Refresh exchanges
        </button>
      </header>
      {loading && <p role="status" className="mb-4 text-muted">Loading exchanges…</p>}
      {error && <p role="alert" className="mb-4 rounded-lg bg-red-50 p-3 text-red-800">{error}</p>}
      {exchanges?.length === 0 && <p className="rounded-xl border border-dashed border-line bg-white p-8 text-center text-muted">You don’t have any purchase exchanges yet.</p>}
      <ul className="space-y-4">
        {exchanges?.map((exchange) => (
          <li key={exchange.id} className="rounded-xl border border-line bg-white p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <ListingPhoto
                  src={exchange.listing_image_url ?? undefined}
                  alt={`Photo of ${exchange.listing_title}`}
                  className="size-16 shrink-0 rounded-lg sm:size-20"
                />
                <div className="min-w-0 wrap-anywhere">
                  <h2 className="text-lg font-bold">{exchange.listing_title}</h2>
                  <p className="text-sm text-muted">{exchange.role === "buyer" ? "You’re the buyer" : "You’re the seller"}</p>
                  <p className="font-semibold">{currency.format(Number(exchange.offered_price))} agreed price</p>
                </div>
              </div>
              <span className="rounded-full border border-line px-3 py-1 text-sm font-semibold">{statusLabels[exchange.status]}</span>
            </div>
            <dl className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm">
              <div><dt className="font-semibold">Buyer</dt><dd>{exchange.buyer_confirmed_at ? "Confirmed" : "Awaiting confirmation"}</dd></div>
              <div><dt className="font-semibold">Seller</dt><dd>{exchange.seller_confirmed_at ? "Confirmed" : "Awaiting confirmation"}</dd></div>
            </dl>
            {exchange.handoff_available ? (
              <PurchaseHandoff exchange={exchange} onUpdate={updateExchange} onSessionExpired={retrySession} onRefresh={refreshExchanges} />
            ) : (
              <p className="mt-4 text-sm text-muted">
                {exchange.status === "VERIFIED"
                  ? "Both participants confirmed. The listing is sold."
                  : exchange.status === "CANCELLED" || exchange.status === "DISPUTED"
                    ? `This exchange is ${statusLabels[exchange.status].toLowerCase()}. Handoff confirmation is closed.`
                    : "Handoff confirmation is unavailable for this exchange."}
              </p>
            )}
          </li>
        ))}
      </ul>
    </main>
  );
}
