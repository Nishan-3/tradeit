import { apiRequest } from "./request";
import type {
  CreateListingInput,
  ListingDetail,
  ListingImage,
  ListingResponse,
  ListingsResponse,
  MarketplaceListingsResponse,
  UpdateListingInput,
} from "../../types/listing";

export type ListingFieldErrors = Partial<Record<keyof CreateListingInput, string[]>>;

interface ListingFailure {
  success?: false;
  message?: string;
  errors?: { formErrors: string[]; fieldErrors: ListingFieldErrors };
}

export class ListingError extends Error {
  readonly fieldErrors: ListingFieldErrors;

  constructor(message: string, fieldErrors: ListingFieldErrors = {}) {
    super(message);
    this.fieldErrors = fieldErrors;
  }
}

async function requestListings<T extends { success: true }>(
  path: string,
  fallback: string,
  options: RequestInit,
): Promise<T> {
  const response = await apiRequest(path, { ...options, credentials: "include" });
  const data: T | ListingFailure | null = await response.json().catch(() => null);
  if (response.ok && data?.success === true) return data;

  if (response.status === 401) {
    throw new ListingError("Your session has expired. Refresh the page to log in again.");
  }

  const failure = data?.success === true ? undefined : data;
  throw new ListingError(
    failure?.message ?? failure?.errors?.formErrors?.[0] ?? fallback,
    failure?.errors?.fieldErrors,
  );
}

async function readListings(path: string, fallback: string, signal: AbortSignal) {
  const data = await requestListings<ListingsResponse>(path, fallback, {
    signal,
    cache: "no-store",
  });
  if (!Array.isArray(data.listings)) throw new ListingError(fallback);
  return data.listings;
}

export function fetchMarketplaceListings(query: string, signal: AbortSignal) {
  return requestListings<MarketplaceListingsResponse>(
    `/api/listings${query ? `?${query}` : ""}`, "Couldn’t load listings.", { signal, cache: "no-store" },
  );
}

export function fetchOwnListings(signal: AbortSignal) {
  return readListings("/api/listings/mine", "Couldn’t load your listings.", signal);
}

export async function fetchListing(id: string, signal: AbortSignal) {
  const { listing } = await requestListings<{ success: true; listing: ListingDetail }>(
    `/api/listings/${encodeURIComponent(id)}`, "Couldn’t load this listing.", {
      signal,
      cache: "no-store",
    },
  );
  return listing;
}

export function createListing(input: CreateListingInput) {
  return requestListings<ListingResponse>(
    "/api/listings", "Couldn’t create your listing.", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    },
  );
}

export function updateListing(id: string, input: UpdateListingInput) {
  return requestListings<ListingResponse>(
    `/api/listings/${encodeURIComponent(id)}`, "Couldn’t save your listing.", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    },
  );
}

export function uploadListingImages(id: string, files: File[]) {
  const body = new FormData();
  for (const file of files) body.append("images", file);

  return requestListings<{ success: true; images: ListingImage[] }>(
    `/api/listings/${encodeURIComponent(id)}/images`, "Couldn’t upload listing images.", {
      method: "POST",
      body,
    },
  );
}

export async function removeListing(id: string) {
  await requestListings(`/api/listings/${encodeURIComponent(id)}`, "Couldn’t remove your listing.", {
    method: "DELETE",
  });
}
