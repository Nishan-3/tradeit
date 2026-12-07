import { useState } from "react";

export function ProfileAvatar({ name, src, className }: { name: string; src?: string | null; className: string }) {
  const [failed, setFailed] = useState<string>();
  const initials = name.trim().split(/\s+/).slice(0, 2).map((part) => Array.from(part)[0]).join("").toUpperCase();
  return (
    <span aria-hidden="true" className={`relative inline-grid shrink-0 place-items-center overflow-hidden rounded-full bg-emerald-100 font-bold text-brand ${className}`}>
      {src && src !== failed
        ? <img src={src} alt="" referrerPolicy="no-referrer" onError={() => setFailed(src)} className="absolute inset-0 size-full object-cover" />
        : initials || "?"}
    </span>
  );
}
