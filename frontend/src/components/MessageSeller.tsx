import { useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { MessagingError, openConversation } from "../api/messages";
import { useAuth } from "../auth/AuthContext";
import { messageThreadPath } from "../auth/paths";
import { listingDetailPath } from "../listings/paths";

const buttonStyle = "inline-block button button-secondary";

export function MessageSeller({ listingId, ownerId }: { listingId: string; ownerId: string }) {
  const { session, retrySession } = useAuth();
  const navigate = useNavigate();
  const inFlight = useRef(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function start() {
    if (inFlight.current) return;
    inFlight.current = true;
    setLoading(true);
    setError("");
    try {
      const id = await openConversation(listingId);
      navigate(messageThreadPath(id));
    } catch (failure) {
      if (failure instanceof MessagingError && failure.status === 401) retrySession();
      setError(failure instanceof MessagingError ? failure.message : "Couldn’t start a conversation.");
    } finally {
      inFlight.current = false;
      setLoading(false);
    }
  }

  if (session.status === "signed-out") return (
    <Link to="/login" state={{ returnTo: listingDetailPath(listingId) }} className={`mt-4 ${buttonStyle}`}>Message Seller</Link>
  );
  if (session.status !== "signed-in" || session.userId === ownerId) return null;

  return (
    <div className="mt-4">
      <button type="button" disabled={loading} onClick={() => void start()}
        className={`${buttonStyle} cursor-pointer disabled:opacity-60`}>
        {loading ? "Opening conversation…" : "Message Seller"}
      </button>
      {error && <p role="alert" className="mt-2 text-sm text-red-800">{error}</p>}
    </div>
  );
}
