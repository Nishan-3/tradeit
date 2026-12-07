import { useState } from "react";
import type { ListingImage } from "../../types/listing";
import { ListingPhoto } from "./ListingPhoto";

export function ListingGallery({ title, images }: { title: string; images: ListingImage[] }) {
  const [active, setActive] = useState(0);
  const photo = images[active] ?? images[0];
  return (
    <section aria-label="Listing photos" className="min-w-0 space-y-3">
      <ListingPhoto src={photo?.image_url} alt={`Photo of ${title}`} fit="object-contain"
        className="listing-media aspect-[4/3] rounded-panel border border-line" />
      {images.length > 1 && (
        <ul className="flex flex-wrap gap-2 px-1 pb-1">
          {images.map((image, index) => (
            <li key={image.id}>
              <button type="button" aria-pressed={index === active} aria-label={`View photo ${index + 1} of ${images.length}`}
                onClick={() => setActive(index)}
                className={`block cursor-pointer rounded-control border p-0.5 ${index === active ? "border-brand ring-1 ring-brand" : "border-line hover:border-control"}`}>
                <ListingPhoto src={image.image_url} alt="" className="size-13 rounded-lg sm:size-16" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
