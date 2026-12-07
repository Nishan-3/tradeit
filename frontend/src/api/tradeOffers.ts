import { apiRequest } from "./request";
import type { Listing } from "../../types/listing";

export interface TradeItem {
  id: string;
  title: string;
  images: string[];
}

export interface TradeOffer {
  id: string;
  status: "PENDING" | "ACCEPTED" | "REJECTED" | "CANCELLED" | "COMPLETED";
  created_at: string;
  updated_at: string;
  sender_name: string;
  recipient_name: string;
  offered_item: TradeItem;
  requested_item: TradeItem;
}

export type TradeDecision = "accept" | "reject" | "withdraw";

export class TradeOfferError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function requestTrade<T>(path: string, options: RequestInit = {}) {
  const response = await apiRequest(`/api/trade-offers${path}`, {
    ...options,
    credentials: "include",
    cache: "no-store",
  });
  const data: (T & { success: true }) | { success: false; message: string } | null =
    await response.json().catch(() => null);
  if (response.ok && data?.success === true) return data;
  throw new TradeOfferError(response.status, response.status === 401
    ? "Your session expired. Log in to continue."
    : data?.success === false ? data.message : "Couldn’t process the trade offer. Try again.");
}

export async function getEligibleTradeListings(signal: AbortSignal) {
  const { listings } = await requestTrade<{ listings: Listing[] }>("/eligible-listings", { signal });
  return listings;
}

export async function createTradeOffer(offeredListingId: string, requestedListingId: string) {
  const { tradeOffer } = await requestTrade<{ tradeOffer: TradeOffer }>("", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ offeredListingId, requestedListingId }),
  });
  return tradeOffer;
}

export async function getTradeOffers(direction: "incoming" | "outgoing", signal: AbortSignal) {
  const { tradeOffers } = await requestTrade<{ tradeOffers: TradeOffer[] }>(`/${direction}`, { signal });
  return tradeOffers;
}

export async function decideTradeOffer(id: string, action: TradeDecision) {
  return requestTrade<{ tradeOffer: TradeOffer; exchangeSessionId?: string }>(
    `/${encodeURIComponent(id)}/${action}`, { method: "PATCH" },
  );
}
