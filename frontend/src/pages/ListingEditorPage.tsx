import { Link, useParams } from "react-router";
import { ListingForm } from "../components/ListingForm";
import { OwnListingsFeedback } from "../components/OwnListingsFeedback";
import { listingManagementPath } from "../listings/paths";
import { useOwnListings } from "../listings/useOwnListings";

function EditListingForm() {
  const { listingId } = useParams();
  const { state, retry } = useOwnListings();

  if (state.status !== "ready") {
    return <OwnListingsFeedback message={state.status === "error" ? state.message : undefined} retry={retry} />;
  }

  const listing = state.listings.find((entry) => entry.id === listingId);
  if (!listing) {
    return <p role="alert" className="surface p-5">This listing isn’t available in your active listings.</p>;
  }

  return <ListingForm listing={listing} key={listing.id} />;
}

export function ListingEditorPage({ mode }: { mode: "create" | "edit" }) {
  return (
    <main id="main-content" tabIndex={-1} className="page-narrow">
      <Link to={listingManagementPath} className="text-sm font-semibold text-brand hover:underline">Back to my listings</Link>
      <h1 className="mb-6 mt-3 page-title">
        {mode === "create" ? "Create listing" : "Edit listing"}
      </h1>
      {mode === "create" ? <ListingForm /> : <EditListingForm />}
    </main>
  );
}
