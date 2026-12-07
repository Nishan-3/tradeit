import { StatusBadge } from "../components/StatusBadge";
import { useEffect, useState } from "react";
import { getExchanges, PurchaseExchangeError } from "../api/purchaseExchanges";
import type { Exchange } from "../api/purchaseExchanges";
import { useAuth } from "../auth/AuthContext";
import { ListingPhoto } from "../components/ListingPhoto";
import { TradeItemPreview } from "../components/TradeItemPreview";
import { PurchaseHandoff } from "../components/PurchaseHandoff";

const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

const statusLabels: Record<Exchange["status"], string> = {
  PENDING: "Pending",
  IN_PROGRESS: "In progress",
  VERIFIED: "Verified",
  DISPUTED: "Disputed",
  CANCELLED: "Cancelled",
};

export function MyExchangesPage() {
  const { retrySession } = useAuth();
  const [exchanges, setExchanges] = useState<Exchange[]>();
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    getExchanges(controller.signal).then(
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

  function updateExchange(updated: Exchange) {
    setExchanges((current) => current?.map((exchange) => exchange.id === updated.id ? updated : exchange));
    refreshExchanges();
  }

  return (
    <main id="main-content" tabIndex={-1} className="page-shell">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <h1 className="page-title">My Exchanges</h1>
        <button type="button" onClick={refreshExchanges} disabled={loading} className="cursor-pointer button button-secondary disabled:opacity-60">
          Refresh exchanges
        </button>
      </header>
      {loading && <p role="status" className="mb-4 text-muted">Loading exchanges…</p>}
      {error && <p role="alert" className="mb-4 notice-error">{error}</p>}
      {exchanges?.length === 0 && <p className="empty-panel p-8 text-center text-muted">You don’t have any exchanges yet.</p>}
      <ul className="space-y-4">
        {exchanges?.map((exchange) => (
          <li key={exchange.id} className="surface p-4 sm:p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              {exchange.kind === "trade" ? (
                <div className="min-w-0">
                  <h2 className="text-lg font-bold">Direct trade</h2>
                  <p className="text-sm text-muted">{exchange.role === "proposer" ? "You proposed this trade" : "You received this offer"}</p>
                </div>
              ) : <div className="flex min-w-0 items-center gap-3">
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
              </div>}
              <StatusBadge status={exchange.status}>{statusLabels[exchange.status]}</StatusBadge>
            </div>
            {exchange.kind === "trade" && (
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                <TradeItemPreview label={exchange.role === "proposer" ? "You give" : "You receive"}
                  title={exchange.offered_item.title} image={exchange.offered_item.image_url ?? undefined} />
                <TradeItemPreview label={exchange.role === "proposer" ? "You receive" : "You give"}
                  title={exchange.requested_item.title} image={exchange.requested_item.image_url ?? undefined} />
              </div>
            )}
            <dl className="mt-4 flex flex-wrap gap-x-6 gap-y-2 text-sm">
              <div>
                <dt className="font-semibold">{exchange.kind === "trade" ? "Proposer" : "Buyer"}</dt>
                <dd>{(exchange.kind === "trade" ? exchange.proposer_confirmed_at : exchange.buyer_confirmed_at) ? "Confirmed" : "Awaiting confirmation"}</dd>
              </div>
              <div>
                <dt className="font-semibold">{exchange.kind === "trade" ? "Recipient" : "Seller"}</dt>
                <dd>{(exchange.kind === "trade" ? exchange.recipient_confirmed_at : exchange.seller_confirmed_at) ? "Confirmed" : "Awaiting confirmation"}</dd>
              </div>
            </dl>
            {exchange.handoff_available ? (
              <PurchaseHandoff exchange={exchange} onUpdate={updateExchange} onSessionExpired={retrySession} onRefresh={refreshExchanges} />
            ) : (
              <p className="mt-4 text-sm text-muted">
                {exchange.status === "VERIFIED"
                  ? (exchange.kind === "trade" ? "Both participants confirmed. Both items are traded." : "Both participants confirmed. The listing is sold.")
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
