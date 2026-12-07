import type { ReactNode } from "react";
import { Link } from "react-router";
import type { Listing, ListingType } from "../../types/listing";
import { publicProfilePath } from "../auth/paths";
import { ListingPhoto } from "./ListingPhoto";

const typeLabels: Record<ListingType, string> = { SELL: "For sale", TRADE: "For trade", BOTH: "Sale or trade" };
const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

interface ListingCardProps {
  listing: Listing;
  detailHref?: string;
  actions?: ReactNode;
}

export function ListingCard({ listing, detailHref, actions }: ListingCardProps) {
  const { title, description, listing_type, price } = listing;
  const displayPrice = listing_type === "TRADE" ? "Trade only"
    : price === null ? "Price unavailable" : currency.format(Number(price));
  const photo = <ListingPhoto src={listing.images?.[0]?.image_url} alt={detailHref ? "" : `Photo of ${title}`}
    className="listing-media aspect-[4/3]" showMissingLabel />;

  return (
    <article className="surface group flex h-full min-w-0 flex-col overflow-hidden transition-shadow hover:shadow-lift">
      <div className="relative">
        {detailHref ? <Link to={detailHref} aria-label={`View ${title}`} tabIndex={-1}
          className="block focus-visible:outline-offset-[-4px]">{photo}</Link> : photo}
        <span className="pointer-events-none absolute bottom-3 left-3 max-w-[calc(100%-1.5rem)] rounded-full bg-white px-2.5 py-1 text-xs font-semibold text-brand shadow-panel">
          {typeLabels[listing_type]}
        </span>
      </div>
      <div className="flex flex-1 flex-col gap-1.5 p-4 wrap-anywhere">
        <h3 className="text-base leading-snug font-semibold">
          {detailHref ? <Link to={detailHref} className="hover:text-brand hover:underline">{title}</Link> : title}
        </h3>
        <p className="text-lg font-bold tracking-tight text-ink">{displayPrice}</p>
        {description?.trim() && <p className="line-clamp-2 text-sm leading-relaxed text-muted">{description}</p>}
        {listing.owner_id && listing.seller_display_name && (
          <p className="mt-auto pt-2 text-sm text-muted">
            <Link to={publicProfilePath(listing.owner_id)} className="font-medium hover:text-brand hover:underline">{listing.seller_display_name}</Link>
          </p>
        )}
        {actions}
      </div>
    </article>
  );
}
