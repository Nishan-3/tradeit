import { StatusBadge } from "../components/StatusBadge";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { decideTradeOffer, getTradeOffers, TradeOfferError } from "../api/tradeOffers";
import type { TradeDecision, TradeOffer } from "../api/tradeOffers";
import { useAuth } from "../auth/AuthContext";
import { myExchangesPath } from "../auth/paths";
import { TradeItemPreview } from "../components/TradeItemPreview";

const statusLabels: Record<TradeOffer["status"], string> = {
  PENDING: "Pending", ACCEPTED: "Accepted", REJECTED: "Rejected", CANCELLED: "Withdrawn", COMPLETED: "Completed",
};

const actionLabels: Record<TradeDecision, string> = { accept: "Accept", reject: "Reject", withdraw: "Withdraw" };
const date = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" });

export function MyTradesPage() {
  const { retrySession } = useAuth();
  const [offers, setOffers] = useState<{ incoming: TradeOffer[]; outgoing: TradeOffer[] }>();
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const [pending, setPending] = useState<string>();
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const busy = useRef(false);

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([getTradeOffers("incoming", controller.signal), getTradeOffers("outgoing", controller.signal)]).then(
      ([incoming, outgoing]) => {
        if (controller.signal.aborted) return;
        setOffers({ incoming, outgoing });
        setLoading(false);
      },
      (failure: unknown) => {
        if (controller.signal.aborted) return;
        if (failure instanceof TradeOfferError && failure.status === 401) retrySession();
        setError(failure instanceof TradeOfferError ? failure.message : "Couldn’t load your trades.");
        setLoading(false);
      },
    );
    return () => controller.abort();
  }, [refresh, retrySession]);

  function refreshOffers() {
    setLoading(true);
    setRefresh((value) => value + 1);
  }

  async function decide(offer: TradeOffer, action: TradeDecision) {
    if (busy.current || loading) return;
    const warning = action === "accept" ? " Both items will be reserved and competing offers closed." : "";
    if (!window.confirm(`${actionLabels[action]} the trade for “${offer.requested_item.title}” and “${offer.offered_item.title}”?${warning}`)) return;
    busy.current = true;
    setPending(offer.id);
    setError("");
    setFeedback("");
    try {
      const { tradeOffer } = await decideTradeOffer(offer.id, action);
      const update = (list: TradeOffer[]) => list.map((item) => item.id === tradeOffer.id ? tradeOffer : item);
      setOffers((current) => current && { incoming: update(current.incoming), outgoing: update(current.outgoing) });
      setFeedback(action === "accept" ? "Trade accepted. Both items are reserved." : action === "reject" ? "Trade rejected." : "Trade withdrawn.");
      refreshOffers();
    } catch (failure) {
      if (failure instanceof TradeOfferError && failure.status === 401) retrySession();
      if (failure instanceof TradeOfferError && failure.status === 409) refreshOffers();
      setError(failure instanceof TradeOfferError ? failure.message : "Couldn’t update the trade offer.");
    } finally {
      busy.current = false;
      setPending(undefined);
    }
  }

  return (
    <main id="main-content" tabIndex={-1} className="page-shell space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="page-title">My Trades</h1>
        <div className="flex flex-wrap items-center gap-4">
          <Link to={myExchangesPath} className="font-semibold text-brand underline">My Exchanges</Link>
          <button type="button" onClick={() => { setError(""); refreshOffers(); }} disabled={loading || Boolean(pending)}
            className="button button-secondary disabled:opacity-60">Refresh trades</button>
        </div>
      </header>
      {feedback && <p role="status" className="notice-success">{feedback}</p>}
      {error && <p role="alert" className="notice-error">{error}</p>}
      {loading && <p role="status" className="text-muted">Loading trades…</p>}
      {offers && (["incoming", "outgoing"] as const).map((direction) => (
        <section key={direction} aria-labelledby={`${direction}-trades`} className="space-y-3">
          <h2 id={`${direction}-trades`} className="text-xl font-bold">{direction === "incoming" ? "Incoming offers" : "Outgoing offers"}</h2>
          {offers[direction].length === 0 ? <p className="empty-panel p-4 text-muted">No {direction} trade offers.</p> : (
            <ul className="space-y-3">
              {offers[direction].map((offer) => (
                <li key={offer.id} className="space-y-4 surface p-4 sm:p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm text-muted">
                      From {offer.sender_name} to {offer.recipient_name} · <time dateTime={offer.created_at}>{date.format(new Date(offer.created_at))}</time>
                    </p>
                    <StatusBadge status={offer.status}>{statusLabels[offer.status]}</StatusBadge>
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <TradeItemPreview label="Offered item" title={offer.offered_item.title} image={offer.offered_item.images[0]} />
                    <TradeItemPreview label="Requested item" title={offer.requested_item.title} image={offer.requested_item.images[0]} />
                  </div>
                  {offer.status === "PENDING" && (
                    <div className="flex flex-wrap gap-2">
                      {(direction === "incoming" ? ["accept", "reject"] as const : ["withdraw"] as const).map((action) => (
                        <button key={action} type="button" disabled={loading || Boolean(pending)} onClick={() => void decide(offer, action)}
                          className={`rounded-lg px-3 py-2 text-sm font-semibold disabled:opacity-60 ${action === "accept" ? "bg-brand text-white" : "border border-line text-brand"}`}>
                          {pending === offer.id ? "Updating…" : actionLabels[action]}
                        </button>
                      ))}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      ))}
    </main>
  );
}
