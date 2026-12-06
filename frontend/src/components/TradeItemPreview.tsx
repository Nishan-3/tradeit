import { ListingPhoto } from "./ListingPhoto";

export function TradeItemPreview({ label, title, image }: { label: string; title: string; image?: string }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <ListingPhoto src={image} alt={`Photo of ${title}`} className="size-16 shrink-0 rounded-lg sm:size-20" />
      <div className="min-w-0 wrap-anywhere">
        <p className="text-sm text-muted">{label}</p>
        <p className="font-semibold">{title}</p>
      </div>
    </div>
  );
}
