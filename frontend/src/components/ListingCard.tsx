import type { ReactNode } from "react";
import { Link } from "react-router";
import type { Listing, ListingType } from "../../types/listing";
import { ListingPhoto } from "./ListingPhoto";

const labelStyles: Record<ListingType, string> = {
  SELL: "bg-emerald-100 text-emerald-900",
  TRADE: "bg-sky-100 text-sky-900",
  BOTH: "bg-violet-100 text-violet-900",
};

const currency = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

interface ListingCardProps {
  listing: Listing;
  detailHref?: string;
  actions?: ReactNode;
}

export function ListingCard({ listing, detailHref, actions }: ListingCardProps) {
  const { title, description, listing_type, price } = listing;
  const displayPrice = price === null
    ? (listing_type === "TRADE" ? "Trade only" : "Price unavailable")
    : currency.format(Number(price));

  return (
    <article className="flex h-full min-w-0 flex-col overflow-hidden rounded-2xl border border-line bg-white">
      <div className="relative">
        <ListingPhoto src={listing.images?.[0]?.image_url} alt={`Photo of ${title}`}
          className="listing-media aspect-video" />
        <span className={`absolute left-3 top-3 rounded-full px-3 py-1 text-xs font-bold ${labelStyles[listing_type]}`}>
          {listing_type}
        </span>
      </div>
      <div className="flex flex-1 flex-col gap-2 p-5 wrap-anywhere">
        <h3 className="text-lg leading-snug font-bold">
          {detailHref ? <Link to={detailHref} className="hover:underline">{title}</Link> : title}
        </h3>
        <p className="flex-1 leading-relaxed text-muted">{description?.trim() ? description : "No description provided."}</p>
        <p className="mt-2 font-bold text-brand">{displayPrice}</p>
        {actions}
      </div>
    </article>
  );
}
