import { apiRequest } from "./request";
interface PurchaseRequestResponse {
  success: true;
  purchaseRequest: { status: "PENDING" };
}

interface PurchaseRequestFailure {
  success: false;
  message?: string;
  errors?: { fieldErrors?: { offeredPrice?: string[] } };
}

const statusMessages: Partial<Record<number, string>> = {
  400: "The offer was invalid. Check the price and try again.",
  401: "Your session expired. Log in to send an offer.",
  403: "You can’t make an offer on this listing.",
  404: "This listing could not be found.",
  409: "This listing can’t receive your offer right now.",
};

export class PurchaseRequestError extends Error {
  readonly status: number;
  readonly priceError?: string;

  constructor(message: string, status: number, priceError?: string) {
    super(message);
    this.status = status;
    this.priceError = priceError;
  }
}

export async function createPurchaseRequest(listingId: string, offeredPrice: number) {
  const response = await apiRequest("/api/purchase-requests", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ listingId, offeredPrice }),
  });

  const data: PurchaseRequestResponse | PurchaseRequestFailure | null = await response.json().catch(() => null);
  if (response.ok && data?.success === true && data.purchaseRequest?.status === "PENDING") {
    return data.purchaseRequest;
  }

  const failure = data?.success === false ? data : undefined;
  const { status } = response;
  const fallback = statusMessages[status] ?? "Couldn’t send your offer. Please try again.";
  throw new PurchaseRequestError(
    status === 401 ? fallback : failure?.message ?? fallback,
    status,
    failure?.errors?.fieldErrors?.offeredPrice?.join(" "),
  );
}

export interface IncomingOffer {
  id: string;
  listing_id: string;
  listing_title: string;
  buyer_display_name: string;
  offered_price: string;
  status: "PENDING" | "ACCEPTED" | "REJECTED" | "CANCELLED" | "COMPLETED";
  created_at: string;
  updated_at: string;
}

export type OfferDecision = "accept" | "reject";

async function requestSellerOffers<T>(path: string, method: "GET" | "PATCH", signal?: AbortSignal) {
  const response = await apiRequest(`/api/purchase-requests/${path}`, {
    method,
    credentials: "include",
    signal,
  });
  const data: (T & { success: true }) | PurchaseRequestFailure | null = await response.json().catch(() => null);
  if (response.ok && data?.success === true) return data;

  const message = response.status === 401
    ? "Your session expired. Log in to manage your offers."
    : data?.success === false ? data.message : undefined;
  throw new PurchaseRequestError(message ?? "Couldn’t complete the request. Please try again.", response.status);
}

export async function getIncomingOffers(signal?: AbortSignal) {
  const data = await requestSellerOffers<{ purchaseRequests: IncomingOffer[] }>("incoming", "GET", signal);
  return data.purchaseRequests;
}

export async function decideOffer(id: string, decision: OfferDecision) {
  const data = await requestSellerOffers<{
    purchaseRequest: Pick<IncomingOffer, "id" | "status" | "updated_at">;
  }>(`${id}/${decision}`, "PATCH");
  return data.purchaseRequest;
}
