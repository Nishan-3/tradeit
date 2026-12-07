import { apiRequest } from "./request";

export interface Conversation {
  id: string;
  listing_id: string | null;
  listing_title: string | null;
  listing_image_url: string | null;
  participant_name: string;
  participant_avatar_url: string | null;
  last_message: string | null;
  last_message_at: string | null;
}

export interface Message {
  id: string;
  body: string;
  created_at: string;
  is_mine: boolean;
}

export class MessagingError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function requestMessages<T>(path: string, options: RequestInit = {}) {
  const response = await apiRequest(`/api/conversations${path}`, { ...options, credentials: "include", cache: "no-store" });
  const payload: (T & { success: true }) | { success: false; message: string } | null = await response.json().catch(() => null);
  if (response.ok && payload?.success === true) return payload;
  throw new MessagingError(response.status, response.status === 401 ? "Log in again to use Messages."
    : payload?.success === false ? payload.message : "Couldn’t complete the messaging request.");
}

function jsonPost(body: object) {
  return { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
}

export async function openConversation(listingId: string) {
  const { conversation } = await requestMessages<{ conversation: { id: string } }>("", jsonPost({ listingId }));
  return conversation.id;
}

export function fetchInbox(page: number, signal: AbortSignal) {
  return requestMessages<{ conversations: Conversation[]; hasMore: boolean }>(`?page=${page}`, { signal });
}

export function fetchMessages(id: string, cursor: { before?: string; after?: string }, signal: AbortSignal) {
  const query = new URLSearchParams(cursor);
  return requestMessages<{ conversation: Conversation; messages: Message[]; hasMore: boolean }>(
    `/${encodeURIComponent(id)}/messages?${query}`, { signal },
  );
}

export async function postMessage(id: string, body: string) {
  const { message } = await requestMessages<{ message: Message }>(`/${encodeURIComponent(id)}/messages`, jsonPost({ body }));
  return message;
}
