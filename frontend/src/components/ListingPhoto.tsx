import { useState } from "react";

export function ListingPhoto({ src, alt, className, fit = "object-cover" }: {
  src?: string;
  alt: string;
  className: string;
  fit?: "object-cover" | "object-contain";
}) {
  const [failedSrc, setFailedSrc] = useState<string>();

  return (
    <div className={`relative grid place-items-center overflow-hidden bg-slate-100 ${className}`}>
      {src && src !== failedSrc ? (
        <img
          src={src}
          alt={alt}
          loading="lazy"
          onError={() => setFailedSrc(src)}
          className={`absolute inset-0 h-full w-full ${fit}`}
        />
      ) : (
        <span className="px-2 text-center text-sm font-medium text-muted">
          {src ? "Photo unavailable" : "No photo"}
        </span>
      )}
    </div>
  );
}
