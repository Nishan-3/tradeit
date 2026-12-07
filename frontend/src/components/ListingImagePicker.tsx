import { useEffect, useId, useRef, useState } from "react";
import type { ChangeEvent } from "react";
import type { ListingImage } from "../../types/listing";
import { ListingPhoto } from "./ListingPhoto";

const imageTypes = ["image/jpeg", "image/png", "image/webp"];
const maxImageBytes = 5 * 1024 * 1024;
const maxImages = 5;

function SelectedImage({ file, onRemove }: { file: File; onRemove: () => void }) {
  const thumbnail = useRef<HTMLImageElement>(null);

  useEffect(() => {
    const image = thumbnail.current;
    if (!image) return;
    const preview = URL.createObjectURL(file);
    image.src = preview;
    return () => URL.revokeObjectURL(preview);
  }, [file]);

  return (
    <li className="min-w-0 rounded-lg border border-line p-2">
      <img ref={thumbnail} alt="" className="aspect-square w-full rounded object-cover" />
      <p className="mt-1 truncate text-sm" title={file.name}>{file.name}</p>
      <button type="button" onClick={onRemove} aria-label={`Remove ${file.name}`}
        className="cursor-pointer text-sm font-semibold text-red-800 hover:underline">
        Remove
      </button>
    </li>
  );
}

export function ListingImagePicker({ images = [], listingTitle, files, onChange }: {
  images?: ListingImage[];
  listingTitle?: string;
  files: File[];
  onChange: (files: File[]) => void;
}) {
  const id = useId();
  const [error, setError] = useState("");
  const slots = Math.max(0, maxImages - images.length);

  function selectFiles(event: ChangeEvent<HTMLInputElement>) {
    const incoming = Array.from(event.currentTarget.files ?? []);
    event.currentTarget.value = "";
    if (!incoming.length) return;

    const next = [...files];
    const errors: string[] = [];
    for (const file of incoming) {
      const supported = file.type
        ? imageTypes.includes(file.type)
        : /\.(jpe?g|png|webp)$/i.test(file.name);
      if (!supported) {
        errors.push(`${file.name} must be a JPEG, PNG, or WebP image.`);
      } else if (file.size === 0 || file.size > maxImageBytes) {
        errors.push(`${file.name} must be nonempty and 5 MB or smaller.`);
      } else if (!next.some((selected) => selected.name === file.name && selected.size === file.size &&
        selected.lastModified === file.lastModified && selected.type === file.type)) {
        if (next.length === slots) {
          errors.push("A listing can have up to five images.");
          break;
        }
        next.push(file);
      }
    }
    setError(errors.join(" "));
    onChange(next);
  }

  return (
    <div className="grid gap-3 rounded-panel border border-dashed border-control bg-canvas p-4">
      {images.length > 0 && (
        <ul aria-label="Existing listing images" className="grid grid-cols-3 gap-2 sm:grid-cols-5">
          {images.map((image, index) => (
            <li key={image.id}>
              <ListingPhoto src={image.image_url}
                alt={listingTitle ? `${listingTitle}, photo ${index + 1}` : `Listing photo ${index + 1}`}
                className="aspect-square rounded-lg border border-line" />
            </li>
          ))}
        </ul>
      )}
      <label htmlFor={id} className="text-sm font-semibold">Listing images (optional)</label>
      <p id={`${id}-hint`} className="text-sm text-muted">Up to five images per listing. JPEG, PNG, or WebP, 5 MB each.</p>
      <input id={id} type="file" accept={imageTypes.join(",")} multiple
        aria-describedby={`${id}-hint`} onChange={selectFiles} disabled={files.length >= slots}
        className="w-full field p-2 text-sm file:mr-3 file:cursor-pointer file:rounded-md file:bg-accent file:px-3 file:py-2 file:font-semibold file:text-brand disabled:opacity-60" />
      {error && <p role="alert" className="break-words text-sm text-red-800">{error}</p>}
      {files.length > 0 && (
        <ul aria-label="Selected listing images" className="grid grid-cols-3 gap-2 sm:grid-cols-5">
          {files.map((file) => (
            <SelectedImage key={JSON.stringify([file.name, file.size, file.lastModified, file.type])}
              file={file} onRemove={() => {
                setError("");
                onChange(files.filter((selected) => selected !== file));
              }} />
          ))}
        </ul>
      )}
    </div>
  );
}
