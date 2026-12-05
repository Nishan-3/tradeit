import { useEffect, useState } from "react";
import type { Listing } from "../../types/listing";
import { fetchOwnListings, ListingError } from "../api/listings";

type OwnListingsState =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; listings: Listing[] };

export function useOwnListings() {
  const [state, setState] = useState<OwnListingsState>({ status: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetchOwnListings(controller.signal).then(
      (listings) => {
        if (!controller.signal.aborted) setState({ status: "ready", listings });
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        setState({
          status: "error",
          message: error instanceof ListingError ? error.message : "Couldn’t load your listings.",
        });
      },
    );

    return () => controller.abort();
  }, [attempt]);

  function retry() {
    setState({ status: "loading" });
    setAttempt((previous) => previous + 1);
  }

  function forgetListing(id: string) {
    setState((previous) => previous.status === "ready" ? {
      status: "ready",
      listings: previous.listings.filter((listing) => listing.id !== id),
    } : previous);
  }

  return { state, retry, forgetListing };
}
