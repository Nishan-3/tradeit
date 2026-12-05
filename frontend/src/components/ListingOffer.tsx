import { useId, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Link } from "react-router";
import type { ListingDetail } from "../../types/listing";
import { createPurchaseRequest, PurchaseRequestError } from "../api/purchaseRequests";
import { useAuth } from "../auth/AuthContext";
import { listingDetailPath } from "../listings/paths";

const maxPrice = 9_999_999_999.99;
const priceHint = "Enter an amount from $0 to $9,999,999,999.99 with up to two decimal places.";

function OfferForm({ listingId }: { listingId: string }) {
  const priceId = useId();
  const { retrySession } = useAuth();
  const submitting = useRef(false);
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<PurchaseRequestError>();
  const blocked = error?.status === 401 || error?.status === 403 ||
    error?.status === 404 || error?.status === 409;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || blocked) return;

    const rawPrice = String(new FormData(event.currentTarget).get("offeredPrice") ?? "").trim();
    const offeredPrice = Number(rawPrice);
    if (rawPrice === "" || offeredPrice < 0 || offeredPrice > maxPrice ||
      !/^\d+(\.\d{1,2})?$/.test(String(offeredPrice))) {
      setError(new PurchaseRequestError("Check your offer amount.", 400, priceHint));
      return;
    }

    submitting.current = true;
    setPending(true);
    setError(undefined);
    try {
      await createPurchaseRequest(listingId, offeredPrice);
      setSent(true);
    } catch (error) {
      submitting.current = false;
      setError(error instanceof PurchaseRequestError
        ? error
        : new PurchaseRequestError("Couldn’t reach TradeIt. Please try again.", 0));
    } finally {
      setPending(false);
    }
  }

  const priceError = error?.priceError;
  return (
    <div className="mt-6 rounded-xl border border-line bg-white p-4">
      <p role="status" className={sent ? "font-semibold text-brand" : "sr-only"}>
        {sent ? "Offer sent. It’s pending the seller’s response." : pending ? "Sending your offer…" : ""}
      </p>
      {!sent && (
        <>
          <form onSubmit={submit} aria-busy={pending} noValidate>
            <fieldset disabled={pending || blocked} className="grid gap-2 disabled:opacity-70">
              <label htmlFor={priceId} className="text-sm font-semibold">Offer amount (USD)</label>
              <input
                id={priceId}
                name="offeredPrice"
                type="number"
                inputMode="decimal"
                min={0}
                max={maxPrice}
                step="0.01"
                required
                aria-invalid={priceError ? true : undefined}
                aria-describedby={`${priceId}-help`}
                className="w-full rounded-lg border border-line px-3 py-2.5 aria-invalid:border-red-600"
              />
              <p id={`${priceId}-help`} className={`text-sm ${priceError ? "text-red-800" : "text-muted"}`}>
                {priceError ?? "Use up to two decimal places."}
              </p>
              <button type="submit"
                className="mt-1 w-fit cursor-pointer rounded-lg bg-brand px-4 py-2.5 font-semibold text-white hover:bg-ink disabled:cursor-not-allowed">
                {pending ? "Sending offer…" : "Make offer"}
              </button>
            </fieldset>
          </form>
          {error && <p role="alert" className="mt-3 text-sm text-red-800">{error.message}</p>}
          {error?.status === 401 && (
            <Link to="/login" state={{ returnTo: listingDetailPath(listingId) }} onClick={retrySession}
              className="mt-2 inline-block font-semibold text-brand underline">
              Log in again
            </Link>
          )}
        </>
      )}
    </div>
  );
}

export function ListingOffer({ listing }: { listing: ListingDetail }) {
  const { session, retrySession } = useAuth();
  if (listing.status !== "ACTIVE" || (listing.listing_type !== "SELL" && listing.listing_type !== "BOTH")) return null;

  if (session.status === "signed-out") {
    return (
      <Link to="/login" state={{ returnTo: listingDetailPath(listing.id) }}
        className="mt-6 inline-block rounded-lg bg-brand px-4 py-2.5 font-semibold text-white hover:bg-ink">
        Log in to make an offer
      </Link>
    );
  }
  if (session.status === "error") {
    return (
      <button type="button" onClick={retrySession} className="mt-6 cursor-pointer font-semibold text-brand underline">
        Retry session check
      </button>
    );
  }
  if (session.status !== "signed-in" || !listing.owner_id || session.userId === listing.owner_id) return null;

  return <OfferForm key={session.userId} listingId={listing.id} />;
}
