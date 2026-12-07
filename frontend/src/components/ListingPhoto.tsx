import { useState } from "react";
import { Icon } from "./Icon";

export function ListingPhoto({ src, alt, className, fit = "object-cover", showMissingLabel = Boolean(alt) }: {
  src?: string;
  alt: string;
  className: string;
  fit?: "object-cover" | "object-contain";
  showMissingLabel?: boolean;
}) {
  const [failedSrc, setFailedSrc] = useState<string>();

  return (
    <div className={`relative grid place-items-center overflow-hidden bg-canvas ${className}`}>
      {src && src !== failedSrc ? (
        <img
          src={src}
          alt={alt}
          loading="lazy"
          onError={() => setFailedSrc(src)}
          className={`absolute inset-0 h-full w-full ${fit}`}
        />
      ) : (
        <span className="grid place-items-center gap-1 px-1 text-center text-xs font-medium text-muted">
          <Icon name="image" className="size-5 opacity-80" />
          {showMissingLabel && (src ? "Photo unavailable" : "No photo")}
        </span>
      )}
    </div>
  );
}
