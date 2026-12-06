import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import type { Listing, ListingDetail } from "../../types/listing";
import { createTradeOffer, getEligibleTradeListings, TradeOfferError } from "../api/tradeOffers";
import { useAuth } from "../auth/AuthContext";
import { myTradesPath } from "../auth/paths";
import { listingDetailPath } from "../listings/paths";
import { TradeItemPreview } from "./TradeItemPreview";

type EligibleListings = { status: "loading" } | { status: "ready"; listings: Listing[] } | { status: "error"; message: string };

function TradeProposal({ listing }: { listing: ListingDetail }) {
  const { retrySession } = useAuth();
  const [eligible, setEligible] = useState<EligibleListings>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);
  const [offeredId, setOfferedId] = useState("");
  const [review, setReview] = useState(false);
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const submitting = useRef(false);
  const offered = eligible.status === "ready" ? eligible.listings.find((item) => item.id === offeredId) : undefined;

  useEffect(() => {
    const controller = new AbortController();
    getEligibleTradeListings(controller.signal).then(
      (listings) => {
        if (!controller.signal.aborted) setEligible({ status: "ready", listings });
      },
      (failure: unknown) => {
        if (controller.signal.aborted) return;
        if (failure instanceof TradeOfferError && failure.status === 401) retrySession();
        setEligible({ status: "error", message: failure instanceof TradeOfferError ? failure.message : "Couldn’t load eligible items." });
      },
    );
    return () => controller.abort();
  }, [attempt, retrySession]);

  async function submit() {
    if (!offered || !review || submitting.current) return;
    submitting.current = true;
    setPending(true);
    setError("");
    try {
      await createTradeOffer(offered.id, listing.id);
      setSent(true);
    } catch (failure) {
      if (failure instanceof TradeOfferError && failure.status === 401) retrySession();
      setReview(false);
      setError(failure instanceof TradeOfferError ? failure.message : "Couldn’t send your trade offer.");
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  if (sent) return (
    <div className="mt-4 rounded-xl border border-line bg-white p-4">
      <p role="status" className="font-semibold text-brand">Trade offer sent. Status: Pending.</p>
      <Link to={myTradesPath} className="text-sm font-semibold text-brand underline">View My Trades</Link>
    </div>
  );

  return (
    <section aria-label="Propose an item trade" className="mt-4 space-y-4 rounded-xl border border-line bg-white p-4">
      <TradeItemPreview label="Item you want" title={listing.title} image={listing.images?.[0]?.image_url} />
      {eligible.status === "loading" && <p role="status">Loading your eligible items…</p>}
      {eligible.status === "error" && (
        <div>
          <p role="alert" className="text-red-800">{eligible.message}</p>
          <button type="button" className="font-semibold text-brand underline" onClick={() => {
            setEligible({ status: "loading" });
            setAttempt((value) => value + 1);
          }}>Try again</button>
        </div>
      )}
      {eligible.status === "ready" && eligible.listings.length === 0 && (
        <p className="text-sm text-muted">You have no available items listed for trade. List an item as Trade or Sell or trade to make an offer.</p>
      )}
      {error && <p role="alert" className="text-sm text-red-800">{error}</p>}
      {eligible.status === "ready" && eligible.listings.length > 0 && (
        <div className="space-y-3">
          {review ? <p role="status">Offer “{offered?.title}” in exchange for “{listing.title}”?</p> : (
            <label className="block space-y-1 text-sm font-semibold">
              <span>Choose an item to offer</span>
              <select
                value={offeredId}
                onChange={(event) => { setOfferedId(event.target.value); setError(""); }}
                className="block w-full rounded-lg border border-line bg-white p-2"
              >
                <option value="">Select one of your items</option>
                {eligible.listings.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
              </select>
            </label>
          )}
          {offered && <TradeItemPreview label="Item you’re offering" title={offered.title} image={offered.images?.[0]?.image_url} />}
          {review ? (
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={pending} onClick={() => void submit()} className="rounded-lg bg-brand px-3 py-2 font-semibold text-white disabled:opacity-60">
                {pending ? "Sending trade offer…" : "Send trade offer"}
              </button>
              <button type="button" disabled={pending} onClick={() => setReview(false)} className="rounded-lg border border-line px-3 py-2 font-semibold text-brand">Back</button>
            </div>
          ) : (
            <button type="button" disabled={!offered} onClick={() => setReview(true)} className="rounded-lg bg-brand px-3 py-2 font-semibold text-white disabled:opacity-60">
              Review trade
            </button>
          )}
        </div>
      )}
    </section>
  );
}

export function ListingTradeOffer({ listing }: { listing: ListingDetail }) {
  const { session, retrySession } = useAuth();
  const [open, setOpen] = useState(false);
  const { id, listing_type: type, owner_id: ownerId } = listing;
  if (listing.status !== "ACTIVE" || !["TRADE", "BOTH"].includes(type) || !ownerId) return null;
  if (session.status === "signed-out") return (
    <Link to="/login" state={{ returnTo: listingDetailPath(id) }}
      className="mt-4 inline-block rounded-lg border border-line px-4 py-2.5 font-semibold text-brand">
      Log in to propose a trade
    </Link>
  );
  if (session.status === "error") return (
    <button type="button" onClick={retrySession} className="mt-4 font-semibold text-brand underline">Retry session to propose a trade</button>
  );
  if (session.status !== "signed-in" || session.userId === ownerId) return null;
  return open ? <TradeProposal listing={listing} key={session.userId} /> : (
    <button type="button" onClick={() => setOpen(true)} className="mt-4 rounded-lg border border-line px-4 py-2.5 font-semibold text-brand hover:bg-emerald-50">
      Propose trade
    </button>
  );
}
