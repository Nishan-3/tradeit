import { useLayoutEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Link, useParams } from "react-router";
import { fetchInbox, fetchMessages, MessagingError, postMessage } from "../api/messages";
import type { Conversation, Message } from "../api/messages";
import { useAuth } from "../auth/AuthContext";
import { messagesPath, messageThreadPath } from "../auth/paths";
import { useVisiblePolling } from "../auth/useVisiblePolling";
import { ListingPhoto } from "../components/ListingPhoto";
import { ProfileAvatar } from "../components/ProfileAvatar";

const timeFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
const outlineButton = "button button-secondary";

function mergeMessages(previous: Message[], next: Message[]) {
  const map = new Map(previous.map((message) => [message.id, message]));
  for (const message of next) map.set(message.id, message);
  return [...map.values()].sort((a, b) => BigInt(a.id) < BigInt(b.id) ? -1 : 1);
}

function ConversationInbox({ selected }: { selected?: string }) {
  const { retrySession } = useAuth();
  const [page, setPage] = useState(1);
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{ page: number; items: Conversation[]; hasMore: boolean }>();
  const [error, setError] = useState("");
  const inbox = result?.page === page ? result : undefined;

  useVisiblePolling(async (signal) => {
    try {
      const data = await fetchInbox(page, signal);
      if (signal.aborted) return;
      setResult({ page, items: data.conversations, hasMore: data.hasMore });
      setError("");
    } catch (failure) {
      if (signal.aborted) return;
      if (failure instanceof MessagingError && failure.status === 401) {
        retrySession();
        return false;
      }
      setError(failure instanceof MessagingError ? failure.message : "Couldn’t load conversations.");
    }
  }, 8_000, revision);

  function changePage(next: number) {
    setPage(next);
    setRevision((value) => value + 1);
    setError("");
  }

  return (
    <aside aria-label="Conversations" className={`min-w-0 surface ${selected ? "hidden md:block" : ""}`}>
      <h2 className="border-b border-line px-4 py-4 text-lg font-bold">Inbox</h2>
      {error && <p role="alert" className="px-4 py-3 text-sm text-red-800">{error}</p>}
      {!inbox && !error && <p role="status" className="p-4 text-muted">Loading conversations…</p>}
      {inbox?.items.length === 0 && <p className="p-4 text-sm text-muted">{page === 1 ? "No conversations yet. Open a marketplace listing to message its seller." : "No conversations on this page."}</p>}
      <ul className="divide-y divide-line md:max-h-[33rem] md:overflow-y-auto">
        {inbox?.items.map((conversation) => (
          <li key={conversation.id}>
            <Link to={messageThreadPath(conversation.id)} aria-current={selected === conversation.id ? "page" : undefined}
              className={`flex items-center gap-3 px-4 py-3 hover:bg-emerald-50 ${selected === conversation.id ? "bg-emerald-50" : ""}`}>
              <ProfileAvatar name={conversation.participant_name} src={conversation.participant_avatar_url} className="size-10 text-sm" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{conversation.participant_name}</p>
                {conversation.listing_title && <p className="truncate text-sm text-muted">{conversation.listing_title}</p>}
                <p className="truncate text-sm">{conversation.last_message ?? "No messages yet"}</p>
                {conversation.last_message_at && <time className="text-xs text-muted" dateTime={conversation.last_message_at}>{timeFormat.format(new Date(conversation.last_message_at))}</time>}
              </div>
              {conversation.listing_image_url && <ListingPhoto src={conversation.listing_image_url} alt="" className="size-10 shrink-0 rounded-md" />}
            </Link>
          </li>
        ))}
      </ul>
      {(page > 1 || inbox?.hasMore) && (
        <div className="flex justify-between gap-2 border-t border-line p-3">
          <button type="button" disabled={page <= 1} onClick={() => changePage(page - 1)} className={outlineButton}>Previous</button>
          <button type="button" disabled={!inbox?.hasMore} onClick={() => changePage(page + 1)} className={outlineButton}>Next</button>
        </div>
      )}
    </aside>
  );
}

function MessageThread({ id }: { id: string }) {
  const { retrySession } = useAuth();
  const [conversation, setConversation] = useState<Conversation>();
  const [messages, setMessages] = useState<Message[]>([]);
  const [hasOlder, setHasOlder] = useState(false);
  const [olderLoading, setOlderLoading] = useState(false);
  const [revision, setRevision] = useState(0);
  const [error, setError] = useState("");
  const [sendError, setSendError] = useState("");
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const newestReceived = useRef<string>(undefined);
  const sendingRef = useRef(false);
  const olderRequest = useRef<AbortController>(undefined);
  const viewport = useRef<HTMLDivElement>(null);
  const scrollPosition = useRef<"bottom" | { top: number; height: number }>(undefined);

  function reportError(failure: unknown) {
    if (failure instanceof MessagingError && failure.status === 401) retrySession();
    return failure instanceof MessagingError ? failure.message : "Couldn’t load or send messages. Try again.";
  }

  useLayoutEffect(() => () => olderRequest.current?.abort(), []);

  useLayoutEffect(() => {
    const container = viewport.current;
    const target = scrollPosition.current;
    scrollPosition.current = undefined;
    if (!container || !target) return;
    container.scrollTop = target === "bottom" ? container.scrollHeight : target.top + container.scrollHeight - target.height;
  }, [messages]);

  useVisiblePolling(async (signal) => {
    try {
      const cursor = newestReceived.current;
      const data = await fetchMessages(id, cursor ? { after: cursor } : {}, signal);
      if (signal.aborted) return;
      setConversation(data.conversation);
      setError("");
      if (!cursor) setHasOlder(data.hasMore);
      if (!data.messages.length) return;
      const panel = viewport.current;
      if (!cursor || (panel && panel.scrollHeight - panel.scrollTop - panel.clientHeight < 80)) {
        scrollPosition.current ??= "bottom";
      }
      newestReceived.current = data.messages.at(-1)?.id;
      setMessages((current) => mergeMessages(current, data.messages));
    } catch (failure) {
      if (signal.aborted) return;
      if (failure instanceof MessagingError && (failure.status === 401 || failure.status === 404)) {
        setConversation(undefined);
        setMessages([]);
        olderRequest.current?.abort();
        setError(reportError(failure));
        return false;
      }
      setError(reportError(failure));
    }
  }, 4_000, revision);

  async function loadOlder() {
    const before = messages[0]?.id;
    if (!before || olderRequest.current) return;
    const controller = new AbortController();
    olderRequest.current = controller;
    setOlderLoading(true);
    setError("");
    try {
      const data = await fetchMessages(id, { before }, controller.signal);
      if (controller.signal.aborted) return;
      const panel = viewport.current;
      if (panel) scrollPosition.current = { top: panel.scrollTop, height: panel.scrollHeight };
      setMessages((current) => mergeMessages(current, data.messages));
      setHasOlder(data.hasMore);
    } catch (failure) {
      if (!controller.signal.aborted) setError(reportError(failure));
    } finally {
      olderRequest.current = undefined;
      if (!controller.signal.aborted) setOlderLoading(false);
    }
  }

  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = draft.trim();
    if (!body || body.length > 2000 || sendingRef.current) return;
    sendingRef.current = true;
    setSending(true);
    setSendError("");
    try {
      const message = await postMessage(id, body);
      scrollPosition.current = "bottom";
      setMessages((current) => mergeMessages(current, [message]));
      setDraft("");
    } catch (failure) {
      setSendError(reportError(failure));
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  }

  return (
    <section aria-label="Message thread" className="min-w-0 surface">
      <Link to={messagesPath} className="inline-block px-4 pt-3 text-sm font-semibold text-brand underline md:hidden">Back to inbox</Link>
      {conversation ? (
        <>
          <header className="flex items-center gap-3 border-b border-line p-4">
            <ProfileAvatar name={conversation.participant_name} src={conversation.participant_avatar_url} className="size-11 text-sm" />
            <div className="min-w-0 flex-1">
              <h2 className="wrap-anywhere text-xl font-semibold tracking-tight">{conversation.participant_name}</h2>
              {conversation.listing_title && <p className="wrap-anywhere text-sm text-muted">{conversation.listing_title}</p>}
            </div>
            {conversation.listing_image_url && <ListingPhoto src={conversation.listing_image_url} alt="" className="size-12 shrink-0 rounded-lg" />}
          </header>
          <div ref={viewport} className="h-[clamp(14rem,48dvh,35rem)] overflow-y-auto overscroll-contain bg-canvas px-4 py-4 sm:px-6" aria-label="Conversation history" tabIndex={0}>
            {hasOlder && <div className="mb-3 text-center">
              <button type="button" onClick={() => void loadOlder()} disabled={olderLoading} className={outlineButton}>
                {olderLoading ? "Loading…" : "Load older messages"}
              </button>
            </div>}
            {messages.length === 0 && <p className="mt-4 text-center text-sm text-muted">No messages yet. Send a message to start the conversation.</p>}
            <ol className="space-y-3" role="log" aria-label="Messages" aria-relevant="additions">
              {messages.map((message) => (
                <li key={message.id} className={`flex ${message.is_mine ? "justify-end" : "justify-start"}`}>
                  <article className={`max-w-[90%] rounded-2xl px-4 py-2 shadow-panel sm:max-w-[80%] ${message.is_mine ? "rounded-br-md bg-accent" : "rounded-bl-md border border-line bg-white"}`}>
                    <span className="sr-only">{message.is_mine ? "You" : conversation.participant_name}</span>
                    <p className="whitespace-pre-wrap wrap-anywhere">{message.body}</p>
                    <time dateTime={message.created_at} className="text-xs text-muted">{timeFormat.format(new Date(message.created_at))}</time>
                  </article>
                </li>
              ))}
            </ol>
          </div>
          <form onSubmit={(event) => void send(event)} className="space-y-2 rounded-b-panel border-t border-line bg-white p-4">
            <label htmlFor="message-body" className="block text-sm font-semibold">Message</label>
            <textarea id="message-body" rows={2} maxLength={2000} value={draft} disabled={sending}
              onChange={(event) => setDraft(event.target.value)} className="field w-full max-h-36 resize-y"
              placeholder="Write a message…" />
            {sendError && <p role="alert" className="text-sm text-red-800">{sendError}</p>}
            <button type="submit" disabled={sending || !draft.trim()}
              className="cursor-pointer button button-primary disabled:opacity-50">
              {sending ? "Sending…" : "Send"}
            </button>
          </form>
        </>
      ) : !error && <p role="status" className="p-4 text-muted">Loading conversation…</p>}
      {error && <div className="space-y-2 px-4 py-3">
        <p role="alert" className="text-sm text-red-800">{error}</p>
        <button type="button" onClick={() => setRevision((value) => value + 1)} className={outlineButton}>Refresh conversation</button>
      </div>}
    </section>
  );
}

export function MessagesPage() {
  const { conversationId } = useParams();
  return (
    <main id="main-content" tabIndex={-1} className="page-shell space-y-5">
      <h1 className="page-title">Messages</h1>
      <div className="grid items-start gap-4 md:grid-cols-[minmax(16rem,1fr)_minmax(0,2fr)]">
        <ConversationInbox selected={conversationId} />
        {conversationId ? <MessageThread key={conversationId} id={conversationId} /> : (
          <p className="hidden surface p-8 text-center text-muted md:block">Select a conversation to read and reply.</p>
        )}
      </div>
    </main>
  );
}
