import type { ReactNode } from "react";
import type { Listing } from "../../types/listing";
import { listingDetailPath } from "../listings/paths";
import { ListingCard } from "./ListingCard";

const grid = "grid gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 lg:gap-5";

interface ListingGridProps {
  listings: Listing[];
  renderActions?: (listing: Listing) => ReactNode;
}

export function ListingGrid({ listings, renderActions }: ListingGridProps) {
  return (
    <ul className={grid}>
      {listings.map((listing) => (
        <li key={listing.id} className="min-w-0">
          <ListingCard listing={listing} detailHref={listingDetailPath(listing.id)} actions={renderActions?.(listing)} />
        </li>
      ))}
    </ul>
  );
}


export function ListingGridSkeleton() {
  return (
    <div role="status">
      <span className="sr-only">Loading listings…</span>
      <div aria-hidden="true" className={grid}>
        {[0, 1, 2, 3].map((index) => (
          <div key={index} className="surface overflow-hidden">
            <div className="skeleton aspect-[4/3]" />
            <div className="space-y-3 p-4">
              <div className="skeleton h-4 w-2/3 rounded" />
              <div className="skeleton h-3 w-1/3 rounded" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
