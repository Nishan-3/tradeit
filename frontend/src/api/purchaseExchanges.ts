export interface PurchaseExchange {
  id: string;
  status: "PENDING" | "IN_PROGRESS" | "VERIFIED" | "DISPUTED" | "CANCELLED";
  created_at: string;
  listing_title: string;
  listing_image_url: string | null;
  offered_price: string;
  role: "buyer" | "seller";
  buyer_confirmed_at: string | null;
  seller_confirmed_at: string | null;
  handoff_available: boolean;
}

export interface HandoffChallenge {
  code: string;
  expiresAt: string;
}

export function normalizeHandoffCode(code: string) {
  return code.toUpperCase().replace(/[ -]/g, "");
}

export const handoffCodePattern = /^[0123456789ABCDEFGHJKMNPQRSTVWXYZ]{12}$/;

export class PurchaseExchangeError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function requestExchange<T>(path: string, options: RequestInit = {}) {
  const response = await fetch(`/api/purchase-exchanges${path}`, {
    ...options,
    credentials: "include",
    cache: "no-store",
  });
  const data: (T & { success: true }) | { success: false; message: string } | null =
    await response.json().catch(() => null);
  if (response.ok && data?.success === true) return data;
  const message = data?.success === false ? data.message : "Couldn’t process the exchange. Please try again.";
  throw new PurchaseExchangeError(response.status, message);
}

export async function getPurchaseExchanges(signal: AbortSignal) {
  const { exchanges } = await requestExchange<{ exchanges: PurchaseExchange[] }>("", { signal });
  return exchanges;
}

export async function rotateHandoffChallenge(id: string) {
  const { challenge } = await requestExchange<{ challenge: HandoffChallenge }>(`/${id}/challenge`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}",
  });
  return challenge;
}

export async function confirmHandoff(id: string, code: string) {
  const { exchange } = await requestExchange<{ exchange: PurchaseExchange }>(`/${id}/confirm`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code, handoffConfirmed: true }),
  });
  return exchange;
}
