import { useCallback, useEffect, useState } from "react";
import { QRCodeCanvas } from "qrcode.react";
import {
  confirmHandoff, handoffCodePattern, normalizeHandoffCode, PurchaseExchangeError, rotateHandoffChallenge,
} from "../api/purchaseExchanges";
import type { Exchange, HandoffChallenge } from "../api/purchaseExchanges";
import { HandoffQrScanner } from "./HandoffQrScanner";

const secondaryButton = "cursor-pointer button button-secondary disabled:opacity-60";
const primaryButton = "cursor-pointer button button-primary hover:bg-ink disabled:opacity-60";

export function PurchaseHandoff({ exchange, onUpdate, onSessionExpired, onRefresh }: {
  exchange: Exchange;
  onUpdate: (exchange: Exchange) => void;
  onSessionExpired: () => void;
  onRefresh: () => void;
}) {
  const [challenge, setChallenge] = useState<HandoffChallenge>();
  const [expired, setExpired] = useState(false);
  const [copyFeedback, setCopyFeedback] = useState("");
  const [code, setCode] = useState("");
  const [camera, setCamera] = useState(false);
  const [review, setReview] = useState(false);
  const [pending, setPending] = useState<"challenge" | "confirm">();
  const [error, setError] = useState("");
  const [feedback, setFeedback] = useState("");
  const firstParticipant = exchange.role === "buyer" || exchange.role === "proposer";
  const firstConfirmation = exchange.kind === "trade" ? exchange.proposer_confirmed_at : exchange.buyer_confirmed_at;
  const secondConfirmation = exchange.kind === "trade" ? exchange.recipient_confirmed_at : exchange.seller_confirmed_at;
  const myConfirmation = firstParticipant ? firstConfirmation : secondConfirmation;
  const peerConfirmation = firstParticipant ? secondConfirmation : firstConfirmation;
  const normalizedCode = normalizeHandoffCode(code);

  useEffect(() => {
    if (!challenge) return;
    const timer = setTimeout(() => {
      setChallenge(undefined);
      setExpired(true);
      setCopyFeedback("");
    }, Math.max(0, Date.parse(challenge.expiresAt) - Date.now()));
    return () => clearTimeout(timer);
  }, [challenge]);

  const readCode = useCallback((scanned: string) => {
    setCode(scanned);
    setCamera(false);
    setReview(true);
    setError("");
  }, []);

  function reportError(failure: unknown) {
    if (failure instanceof PurchaseExchangeError) {
      if (failure.status === 401) onSessionExpired();
      if (failure.status === 409) onRefresh();
    }
    setError(failure instanceof PurchaseExchangeError ? failure.message : "Couldn’t process the exchange. Please try again.");
  }

  async function showChallenge() {
    setPending("challenge");
    setChallenge(undefined);
    setExpired(false);
    setCopyFeedback("");
    setError("");
    try {
      setChallenge(await rotateHandoffChallenge(exchange));
    } catch (failure) {
      reportError(failure);
    } finally {
      setPending(undefined);
    }
  }

  async function copyCode() {
    if (!challenge || Date.parse(challenge.expiresAt) <= Date.now()) return;
    try {
      await navigator.clipboard.writeText(challenge.code);
      setCopyFeedback("Code copied.");
    } catch {
      setCopyFeedback("Couldn’t copy automatically. Select the code to copy it.");
    }
  }

  async function submitConfirmation() {
    if (!review || pending || myConfirmation || !handoffCodePattern.test(normalizedCode)) return;
    setPending("confirm");
    setError("");
    try {
      const updated = await confirmHandoff(exchange, normalizedCode);
      setCode("");
      setReview(false);
      setFeedback("Your handoff confirmation was recorded.");
      onUpdate(updated);
    } catch (failure) {
      setCode("");
      setReview(false);
      reportError(failure);
    } finally {
      setPending(undefined);
    }
  }

  return (
    <div className="mt-4 space-y-4 border-t border-line pt-4 text-sm">
      {feedback && <p role="status" className="text-brand">{feedback}</p>}
      {error && <p role="alert" className="text-red-800">{error}</p>}

      {!peerConfirmation && (
        <section className="space-y-2">
          <h3 className="font-bold">Your confirmation code</h3>
          <p className="text-muted">Show this code to the other participant in person. Each code lasts two minutes.</p>
          {challenge && (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <code className="select-all rounded-lg bg-slate-100 px-3 py-2 text-base font-bold tracking-wide">
                  {challenge.code.match(/.{4}/g)?.join("-")}
                </code>
                <button type="button" onClick={() => void copyCode()} className={secondaryButton}>Copy code</button>
              </div>
              {copyFeedback && <p role="status" className="text-brand">{copyFeedback}</p>}
              <p className="text-muted">Expires at {new Date(challenge.expiresAt).toLocaleTimeString()}.</p>
              <details>
                <summary className="w-fit cursor-pointer font-semibold text-brand">Show QR code (optional)</summary>
                <QRCodeCanvas value={challenge.code} size={192} marginSize={4} title="Your handoff QR code" />
              </details>
            </div>
          )}
          {expired && <p role="status" className="text-muted">Your code expired. Generate a new code to continue.</p>}
          <button type="button" disabled={Boolean(pending)} onClick={() => void showChallenge()} className={secondaryButton}>
            {pending === "challenge" ? "Generating…" : challenge || expired ? "Generate new code" : "Generate code"}
          </button>
        </section>
      )}

      {myConfirmation ? (
        <p className="text-muted">You’ve already confirmed your handoff.</p>
      ) : (
        <section className="space-y-3">
          <h3 className="font-bold">Confirm your handoff</h3>
          {review ? (
            <div className="space-y-3 rounded-lg bg-accent p-4">
              <p>
                {exchange.kind === "trade"
                  ? `Confirm that you handed over “${firstParticipant ? exchange.offered_item.title : exchange.requested_item.title}”
                    and received “${firstParticipant ? exchange.requested_item.title : exchange.offered_item.title}” in person.
                    Both items will be marked traded once both participants confirm.`
                  : `Confirm that you ${firstParticipant ? "received" : "handed over"} “${exchange.listing_title}” in person.
                    The listing will be marked sold once both participants confirm.`}
              </p>
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={Boolean(pending)} onClick={() => void submitConfirmation()} className={primaryButton}>
                  {pending === "confirm" ? "Confirming…" : "Confirm handoff"}
                </button>
                <button type="button" disabled={Boolean(pending)} onClick={() => { setReview(false); setCode(""); }} className={secondaryButton}>
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <>
              <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => {
                event.preventDefault();
                if (!pending && handoffCodePattern.test(normalizedCode)) readCode(normalizedCode);
              }}>
                <label className="flex min-w-0 flex-col gap-1 font-semibold">
                  Enter the other participant’s code
                  <input
                    type="text"
                    value={code}
                    onChange={(event) => setCode(event.target.value)}
                    maxLength={32}
                    required
                    autoComplete="off"
                    autoCapitalize="characters"
                    spellCheck={false}
                    className="rounded-lg border border-line p-2 font-mono"
                  />
                </label>
                <button type="submit" disabled={Boolean(pending) || !handoffCodePattern.test(normalizedCode)} className={secondaryButton}>
                  Review handoff
                </button>
              </form>
              {camera ? <HandoffQrScanner onCode={readCode} onClose={() => setCamera(false)} /> : (
                <button type="button" onClick={() => setCamera(true)} disabled={Boolean(pending)} className="cursor-pointer font-semibold text-brand underline">
                  Scan a QR code instead
                </button>
              )}
            </>
          )}
        </section>
      )}
    </div>
  );
}
