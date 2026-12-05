import type { ReactNode } from "react";
import type { Listing } from "../../types/listing";
import { listingDetailPath } from "../listings/paths";
import { ListingCard } from "./ListingCard";

interface ListingGridProps {
  listings: Listing[];
  renderActions?: (listing: Listing) => ReactNode;
}

export function ListingGrid({ listings, renderActions }: ListingGridProps) {
  return (
    <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {listings.map((listing) => (
        <li key={listing.id} className="min-w-0">
          <ListingCard listing={listing} detailHref={listingDetailPath(listing.id)} actions={renderActions?.(listing)} />
        </li>
      ))}
    </ul>
  );
}
