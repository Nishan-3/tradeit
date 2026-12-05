import { useRef, useState } from "react";
import type { FormEvent, ReactNode } from "react";
import { Link, useNavigate } from "react-router";
import type { CreateListingInput, Listing, ListingType, UpdateListingInput } from "../../types/listing";
import { createListing, ListingError, updateListing, uploadListingImages } from "../api/listings";
import type { ListingFieldErrors } from "../api/listings";
import { listingManagementPath } from "../listings/paths";
import { ListingImagePicker } from "./ListingImagePicker";

const inputClass = "w-full rounded-lg border border-line bg-white px-3 py-2.5 aria-invalid:border-red-600";

function Field({ name, label, errors, children }: {
  name: keyof CreateListingInput;
  label: string;
  errors?: string[];
  children: ReactNode;
}) {
  return (
    <div>
      <label htmlFor={name} className="mb-1.5 block text-sm font-semibold">{label}</label>
      {children}
      {!!errors?.length && <p id={`${name}-error`} className="mt-1 text-sm text-red-800">{errors.join(" ")}</p>}
    </div>
  );
}

export function ListingForm({ listing }: { listing?: Listing }) {
  const navigate = useNavigate();
  const [listingType, setListingType] = useState<ListingType>(listing?.listing_type ?? "SELL");
  const [pending, setPending] = useState<"save" | "upload">();
  const submitting = useRef(false);
  const [files, setFiles] = useState<File[]>([]);
  const [savedId, setSavedId] = useState<string>();
  const [error, setError] = useState("");
  const [fieldErrors, setFieldErrors] = useState<ListingFieldErrors>({});
  const priceRequired = listingType !== "TRADE";

  function fieldProps(name: keyof CreateListingInput, hintId?: string) {
    const invalid = !!fieldErrors[name]?.length;
    return {
      id: name,
      name,
      className: inputClass,
      "aria-invalid": invalid,
      "aria-describedby": [hintId, invalid ? `${name}-error` : undefined].filter(Boolean).join(" ") || undefined,
    };
  }

  async function saveListing(form: FormData) {
    const title = String(form.get("title") ?? "").trim();
    const description = String(form.get("description") ?? "");
    const rawPrice = String(form.get("price") ?? "").trim();
    const price = rawPrice === "" ? null : Number(rawPrice);

    if (!title) {
      throw new ListingError("Check the highlighted fields.", { title: ["Enter a title."] });
    }
    if (price !== null && (!Number.isFinite(price) || price < 0)) {
      throw new ListingError("Check the highlighted fields.", { price: ["Enter a valid price of zero or more."] });
    }

    if (!listing) {
      const { listing: created } = await createListing({
        title,
        description: description.trim() ? description : undefined,
        price,
        listing_type: listingType,
      });
      return created.id;
    }

    const changes: UpdateListingInput = {};
    const nextDescription = description.trim() ? description : null;
    if (title !== listing.title) changes.title = title;
    if (description !== (listing.description ?? "")) changes.description = nextDescription;
    if (price !== (listing.price === null ? null : Number(listing.price))) changes.price = price;
    if (listingType !== listing.listing_type) changes.listing_type = listingType;

    if (Object.keys(changes).length > 0) {
      await updateListing(listing.id, changes);
    } else if (!files.length) {
      throw new ListingError("Change a field or select images before saving.");
    }
    return listing.id;
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || (savedId && !files.length)) return;

    submitting.current = true;
    setError("");
    setFieldErrors({});
    let uploading = false;

    try {
      setPending(savedId ? "upload" : "save");
      const id = savedId ?? await saveListing(new FormData(event.currentTarget));

      if (files.length) {
        setSavedId(id);
        setPending("upload");
        uploading = true;
        await uploadListingImages(id, files);
      }

      navigate(listingManagementPath, {
        replace: true,
        state: { listingChange: listing ? "updated" : "created" },
      });
    } catch (error) {
      const message = error instanceof ListingError ? error.message : "Couldn’t reach TradeIt. Please try again.";
      setError(uploading
        ? `${listing ? "Your listing is saved." : "Your listing was created."} Image upload failed. ${message}`
        : message);
      if (!uploading && error instanceof ListingError) setFieldErrors(error.fieldErrors);
    } finally {
      submitting.current = false;
      setPending(undefined);
    }
  }

  return (
    <div className="rounded-2xl border border-line bg-white p-5 sm:p-7">
      {error && <p role="alert" className="mb-5 rounded-lg bg-red-50 p-3 text-red-800">{error}</p>}
      <form onSubmit={submit} aria-busy={!!pending}>
        <fieldset disabled={!!pending} className="grid gap-5 disabled:opacity-70">
          <fieldset disabled={!!savedId} className="grid gap-5 disabled:opacity-70">
            <Field name="title" label="Title" errors={fieldErrors.title}>
              <input {...fieldProps("title")} defaultValue={listing?.title} required maxLength={150} />
            </Field>
            <Field name="description" label="Description (optional)" errors={fieldErrors.description}>
              <textarea {...fieldProps("description")} defaultValue={listing?.description ?? ""} rows={5} />
            </Field>
            <div className="grid gap-5 sm:grid-cols-2">
              <Field name="listing_type" label="Listing type" errors={fieldErrors.listing_type}>
                <select
                  {...fieldProps("listing_type")}
                  value={listingType}
                  onChange={(event) => setListingType(event.target.value as ListingType)}
                  className={`${inputClass} appearance-none pr-9 listing-type-select`}
                >
                  <option value="SELL">Sell</option>
                  <option value="TRADE">Trade</option>
                  <option value="BOTH">Sell or trade</option>
                </select>
              </Field>
              <Field name="price" label={priceRequired ? "Price (USD)" : "Price (USD, optional)"} errors={fieldErrors.price}>
                <input
                  {...fieldProps("price")}
                  type="number"
                  inputMode="decimal"
                  min="0"
                  step="any"
                  required={priceRequired}
                  defaultValue={listing?.price ?? ""}
                />
              </Field>
            </div>
          </fieldset>
          <ListingImagePicker images={listing?.images} listingTitle={listing?.title} files={files} onChange={setFiles} />
          <div className="flex flex-wrap items-center gap-4 border-t border-line pt-5">
            <button type="submit" disabled={!!savedId && files.length === 0}
              className="cursor-pointer rounded-lg bg-brand px-4 py-2.5 font-semibold text-white hover:bg-ink disabled:cursor-not-allowed disabled:opacity-60">
              {pending === "upload" ? "Uploading images…" :
                pending === "save" ? (listing ? "Saving…" : "Creating…") :
                savedId ? "Retry image upload" : listing ? "Save changes" : "Create listing"}
            </button>
            {pending ? (
              <span role="status" className="sr-only">
                {pending === "upload" ? "Uploading listing images." : "Saving listing."}
              </span>
            ) : (
              <Link to={listingManagementPath} className="font-semibold text-brand hover:underline">
                {savedId ? "Back to my listings" : "Cancel"}
              </Link>
            )}
          </div>
        </fieldset>
      </form>
    </div>
  );
}
