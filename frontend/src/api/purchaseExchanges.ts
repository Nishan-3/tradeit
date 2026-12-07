import { apiRequest } from "./request";
interface ExchangeProgress {
  id: string;
  status: "PENDING" | "IN_PROGRESS" | "VERIFIED" | "DISPUTED" | "CANCELLED";
  created_at: string;
  handoff_available: boolean;
}

interface PurchaseExchange extends ExchangeProgress {
  kind: "purchase";
  listing_title: string;
  listing_image_url: string | null;
  offered_price: string;
  role: "buyer" | "seller";
  buyer_confirmed_at: string | null;
  seller_confirmed_at: string | null;
}

interface TradeExchangeItem {
  id: string;
  title: string;
  image_url: string | null;
}

interface TradeExchange extends ExchangeProgress {
  kind: "trade";
  offered_item: TradeExchangeItem;
  requested_item: TradeExchangeItem;
  role: "proposer" | "recipient";
  proposer_confirmed_at: string | null;
  recipient_confirmed_at: string | null;
}

export type Exchange = PurchaseExchange | TradeExchange;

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

async function requestExchange<T>(kind: Exchange["kind"], path: string, options: RequestInit = {}) {
  const response = await apiRequest(`/api/${kind}-exchanges${path}`, {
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

export async function getExchanges(signal: AbortSignal) {
  const [purchases, trades] = await Promise.all([
    requestExchange<{ exchanges: Omit<PurchaseExchange, "kind">[] }>("purchase", "", { signal }),
    requestExchange<{ exchanges: Omit<TradeExchange, "kind">[] }>("trade", "", { signal }),
  ]);
  const exchanges: Exchange[] = [
    ...purchases.exchanges.map((exchange) => ({ ...exchange, kind: "purchase" as const })),
    ...trades.exchanges.map((exchange) => ({ ...exchange, kind: "trade" as const })),
  ];
  return exchanges.sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
}

export async function rotateHandoffChallenge({ kind, id }: Exchange) {
  const { challenge } = await requestExchange<{ challenge: HandoffChallenge }>(kind, `/${id}/challenge`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}",
  });
  return challenge;
}

export async function confirmHandoff({ kind, id }: Exchange, code: string): Promise<Exchange> {
  const path = `/${id}/confirm`;
  const options = {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ code, handoffConfirmed: true }),
  };
  if (kind === "trade") {
    const { exchange } = await requestExchange<{ exchange: Omit<TradeExchange, "kind"> }>(kind, path, options);
    return { ...exchange, kind };
  }

  const { exchange } = await requestExchange<{ exchange: Omit<PurchaseExchange, "kind"> }>(kind, path, options);
  return { ...exchange, kind };
}
