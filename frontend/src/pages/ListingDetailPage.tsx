import { useEffect, useState } from "react";
import { Link, useParams } from "react-router";
import type { ListingDetail as ListingDetailData } from "../../types/listing";
import { fetchListing, ListingError } from "../api/listings";
import { publicProfilePath } from "../auth/paths";
import { ListingGallery } from "../components/ListingGallery";
import { ProfileAvatar } from "../components/ProfileAvatar";
import { Icon } from "../components/Icon";
import { getPublicProfile } from "../api/profile";
import { ListingTradeOffer } from "../components/ListingTradeOffer";
import { MessageSeller } from "../components/MessageSeller";
import { ListingOffer } from "../components/ListingOffer";

const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

type DetailState = { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; listing: ListingDetailData };

function Seller({ id, name }: { id: string; name: string }) {
  const [avatar, setAvatar] = useState<string | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    void getPublicProfile(id, controller.signal).then(({ profile }) => {
      if (!controller.signal.aborted) setAvatar(profile.avatar_url);
    }, () => undefined);
    return () => controller.abort();
  }, [id]);

  return (
    <Link to={publicProfilePath(id)} className="flex w-fit max-w-full items-center gap-3 rounded-control hover:text-brand hover:underline">
      <ProfileAvatar name={name} src={avatar} className="size-10 text-sm" />
      <span className="min-w-0 wrap-anywhere">
        <span className="block text-xs font-medium text-muted">Seller</span>
        <span className="block text-sm font-semibold">{name}</span>
      </span>
    </Link>
  );
}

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

  if (state.status === "loading") return (
    <div role="status" className="grid gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
      <span className="sr-only">Loading listing…</span>
      <div className="skeleton aspect-[4/3] rounded-panel" aria-hidden="true" />
      <div className="skeleton min-h-40 rounded-panel" aria-hidden="true" />
    </div>
  );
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
    <article className="grid min-w-0 items-start gap-5 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:gap-8">
      <ListingGallery title={title} images={images} />
      <div className="surface min-w-0 space-y-5 p-5 sm:p-7">
        <header className="space-y-2">
          <p className="status status-neutral">{listing_type === "SELL" ? "For sale" : listing_type === "TRADE" ? "For trade" : "Sale or trade"}</p>
          <h1 className="page-title wrap-anywhere">{title}</h1>
          <p className="text-2xl font-bold tracking-tight text-brand sm:text-3xl">
            {listing_type === "TRADE" ? "Trade only"
              : price === null ? "Price unavailable" : currency.format(Number(price))}
          </p>
          {listing_type === "TRADE" && price !== null && <p className="text-sm text-muted">Listed value {currency.format(Number(price))}</p>}
        </header>
        <div className="border-y border-line py-4">
          <Seller key={state.listing.owner_id} id={state.listing.owner_id} name={state.listing.seller_display_name ?? "TradeIt member"} />
        </div>
        {state.listing.is_reserved ? (
          <p className="notice-success font-semibold">This item is reserved for an exchange.</p>
        ) : (
          <div>
            <ListingOffer listing={state.listing} />
            <ListingTradeOffer listing={state.listing} />
          </div>
        )}
        <MessageSeller listingId={state.listing.id} ownerId={state.listing.owner_id} />
        <section className="space-y-2 border-t border-line pt-4" aria-labelledby="listing-description">
          <h2 id="listing-description" className="font-semibold">About this listing</h2>
          <p className="whitespace-pre-wrap wrap-anywhere text-muted">{description?.trim() || "No description provided."}</p>
        </section>
      </div>
    </article>
  );
}

export function ListingDetailPage() {
  const { listingId } = useParams();
  return (
    <main id="main-content" tabIndex={-1} className="page-shell">
      <Link to="/" className="mb-5 inline-flex items-center gap-2 text-sm font-semibold text-brand hover:underline">
        <Icon name="left" className="size-4" /> Back to marketplace
      </Link>
      {listingId && <ListingDetail id={listingId} key={listingId} />}
    </main>
  );
}
