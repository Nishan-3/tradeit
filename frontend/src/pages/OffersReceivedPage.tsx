import { useEffect, useState } from "react";
import { decideOffer, getIncomingOffers, PurchaseRequestError } from "../api/purchaseRequests";
import type { IncomingOffer, OfferDecision } from "../api/purchaseRequests";
import { useAuth } from "../auth/AuthContext";

const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });
const date = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short" });

const statusLabels: Record<IncomingOffer["status"], string> = {
  PENDING: "Pending",
  ACCEPTED: "Accepted",
  REJECTED: "Rejected",
  CANCELLED: "Cancelled",
  COMPLETED: "Completed",
};

export function OffersReceivedPage() {
  const { retrySession } = useAuth();
  const [offers, setOffers] = useState<IncomingOffer[]>();
  const [loading, setLoading] = useState(true);
  const [refresh, setRefresh] = useState(0);
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [pending, setPending] = useState<{ id: string; decision: OfferDecision }>();

  useEffect(() => {
    const controller = new AbortController();
    getIncomingOffers(controller.signal).then(
      (incoming) => {
        if (controller.signal.aborted) return;
        setOffers(incoming);
        setLoading(false);
      },
      (failure: unknown) => {
        if (controller.signal.aborted) return;
        if (failure instanceof PurchaseRequestError && failure.status === 401) retrySession();
        setError(failure instanceof PurchaseRequestError ? failure.message : "Couldn’t load offers. Please try again.");
        setLoading(false);
      },
    );
    return () => controller.abort();
  }, [refresh, retrySession]);

  function refreshOffers() {
    setLoading(true);
    setError("");
    setRefresh((current) => current + 1);
  }

  async function confirmDecision(offer: IncomingOffer, decision: OfferDecision) {
    const accepting = decision === "accept";
    const action = accepting ? "Accept" : "Reject";
    const consequence = accepting ? " This will reserve the listing and reject other pending offers." : "";
    if (pending || !window.confirm(`${action} ${offer.buyer_display_name}’s offer for “${offer.listing_title}”?${consequence}`)) return;

    setPending({ id: offer.id, decision });
    setError("");
    setFeedback("");
    try {
      const updated = await decideOffer(offer.id, decision);
      setOffers((current) => current?.map((item) => item.id === updated.id ? { ...item, ...updated } : item));
      setFeedback(accepting ? "Offer accepted and listing reserved." : "Offer rejected.");
      refreshOffers();
    } catch (failure) {
      if (failure instanceof PurchaseRequestError && failure.status === 401) retrySession();
      setError(failure instanceof PurchaseRequestError ? failure.message : "Couldn’t update the offer. Please try again.");
    } finally {
      setPending(undefined);
    }
  }

  return (
    <main className="mx-auto max-w-6xl px-5 py-8 sm:px-8 sm:py-12">
      <h1 className="mb-6 text-3xl font-extrabold tracking-tight sm:text-4xl">Offers Received</h1>
      {feedback && <p role="status" className="mb-5 rounded-lg bg-emerald-100 p-3 text-brand">{feedback}</p>}
      {error && (
        <div className="mb-5 flex flex-wrap items-center gap-3 rounded-lg bg-red-50 p-3 text-red-800">
          <p role="alert">{error}</p>
          <button type="button" onClick={refreshOffers} className="cursor-pointer font-semibold underline">
            Refresh offers
          </button>
        </div>
      )}
      {loading && <p role="status" className="mb-5 text-muted">{offers ? "Refreshing offers…" : "Loading offers…"}</p>}
      {offers?.length === 0 && (
        <p className="rounded-2xl border border-dashed border-line bg-white px-6 py-12 text-center text-muted">
          You haven’t received any offers yet.
        </p>
      )}
      <ul className="space-y-3">
        {offers?.map((offer) => (
          <li key={offer.id} className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-line bg-white p-4 sm:p-5">
            <div>
              <h2 className="text-lg font-bold">{offer.listing_title}</h2>
              <p className="text-sm text-muted">
                {offer.buyer_display_name} · <time dateTime={offer.created_at}>{date.format(new Date(offer.created_at))}</time>
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <p className="font-bold">{currency.format(Number(offer.offered_price))}</p>
              <span className="rounded-full border border-line px-3 py-1 text-sm font-semibold">{statusLabels[offer.status]}</span>
              {offer.status === "PENDING" && (
                <>
                  <button type="button" disabled={loading || Boolean(pending)} onClick={() => void confirmDecision(offer, "accept")}
                    className="cursor-pointer rounded-lg bg-brand px-3 py-2 text-sm font-semibold text-white hover:bg-ink disabled:cursor-wait disabled:opacity-60">
                    {pending?.id === offer.id && pending.decision === "accept" ? "Accepting…" : "Accept"}
                  </button>
                  <button type="button" disabled={loading || Boolean(pending)} onClick={() => void confirmDecision(offer, "reject")}
                    className="cursor-pointer rounded-lg border border-line px-3 py-2 text-sm font-semibold text-red-800 hover:bg-red-50 disabled:cursor-wait disabled:opacity-60">
                    {pending?.id === offer.id && pending.decision === "reject" ? "Rejecting…" : "Reject"}
                  </button>
                </>
              )}
            </div>
          </li>
        ))}
      </ul>
    </main>
  );
}
