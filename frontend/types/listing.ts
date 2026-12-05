export type ListingType = "SELL" | "TRADE" | "BOTH";

export interface ListingImage {
  id: string;
  image_url: string;
  position: number;
}

export interface Listing {
  id: string;
  title: string;
  description: string | null;
  price: string | null;
  listing_type: ListingType;
  status: "ACTIVE";
  created_at: string;
  // Ordered by position on listing reads. Mutation responses may omit images.
  images?: ListingImage[];
}

export interface ListingsResponse {
  success: true;
  count: number;
  listings: Listing[];
}

export interface ListingResponse {
  success: true;
  listing: Listing;
}

export interface ListingDetail extends Listing {
  owner_id: string;
}

export interface CreateListingInput {
  title: string;
  description?: string;
  price: number | null;
  listing_type: ListingType;
}

export type UpdateListingInput = Partial<Omit<CreateListingInput, "description">> & {
  description?: string | null;
};
