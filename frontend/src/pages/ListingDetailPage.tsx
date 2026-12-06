import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import type { ListingDetail as ListingDetailData } from "../../types/listing";
import { fetchListing, ListingError } from "../api/listings";
import { ListingPhoto } from "../components/ListingPhoto";
import { ListingTradeOffer } from "../components/ListingTradeOffer";
import { ListingOffer } from "../components/ListingOffer";

const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

type DetailState = { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; listing: ListingDetailData };

function ListingDetail({ id }: { id: string }) {
  const [state, setState] = useState<DetailState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetchListing(id, controller.signal).then(
      (listing) => {
        if (!controller.signal.aborted) setState({ status: "ready", listing });
      },
      (error) => {
        if (controller.signal.aborted) return;
        setState({
          status: "error",
          message: error instanceof ListingError ? error.message : "Couldn’t load this listing.",
        });
      },
    );
    return () => controller.abort();
  }, [id, attempt]);

  if (state.status === "loading") return <p role="status">Loading listing…</p>;
  if (state.status === "error") {
    return (
      <div>
        <p role="alert">{state.message}</p>
        <button type="button" className="mt-3 cursor-pointer font-semibold text-brand underline"
          onClick={() => {
            setState({ status: "loading" });
            setAttempt((previous) => previous + 1);
          }}>
          Try again
        </button>
      </div>
    );
  }

  const { title, description, listing_type, price, images = [] } = state.listing;
  return (
    <article className="grid gap-6 lg:grid-cols-2">
      <div className="min-w-0 break-words">
        <h1 className="text-3xl font-extrabold sm:text-4xl">{title}</h1>
        <p className="mt-2 text-sm font-semibold text-muted">{listing_type}</p>
        <p className="mt-2 text-xl font-bold text-brand">
          {price === null
            ? (listing_type === "TRADE" ? "Trade only" : "Price unavailable")
            : currency.format(Number(price))}
        </p>
        <p className="mt-4 whitespace-pre-wrap">{description?.trim() || "No description provided."}</p>
        <ListingOffer listing={state.listing} />
        <ListingTradeOffer listing={state.listing} />
      </div>
      {images.length > 0 ? (
        <ul aria-label="Listing photos" className="grid min-w-0 grid-cols-2 gap-3">
          {images.map((image, index) => (
            <li key={image.id} className={index === 0 ? "col-span-2" : undefined}>
              <ListingPhoto src={image.image_url} alt={`${title}, photo ${index + 1}`}
                className="aspect-[4/3] rounded-xl border border-line" fit="object-contain" />
            </li>
          ))}
        </ul>
      ) : (
        <ListingPhoto alt={`Photo of ${title}`} className="aspect-[4/3] rounded-xl border border-line" />
      )}
    </article>
  );
}

export function ListingDetailPage() {
  const { listingId } = useParams();
  return (
    <main className="mx-auto max-w-6xl px-5 py-8 sm:px-8 sm:py-12">
      <Link to="/" className="mb-5 inline-block text-sm font-semibold text-brand hover:underline">
        Back to marketplace
      </Link>
      {listingId && <ListingDetail id={listingId} key={listingId} />}
    </main>
  );
}
