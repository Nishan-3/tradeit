const paths = {
  search: "m21 21-4.35-4.35M19 11a8 8 0 1 1-16 0 8 8 0 0 1 16 0Z",
  swap: "M4 8h16m-4-4 4 4-4 4M20 16H4m4-4-4 4 4 4",
  message: "M20 11a7 7 0 0 1-7 7H9l-5 3v-5a7 7 0 0 1 5-12h4a7 7 0 0 1 7 7Z",
  plus: "M12 5v14m-7-7h14",
  close: "m6 6 12 12M18 6 6 18",
  image: "M4 18l4.5-4.5L12 17l3.5-5L20 17M4 4h16v16H4zm10 5h.01",
  left: "m14 6-6 6 6 6",
  sliders: "M4 7h16M4 17h16M9 4v6m6 4v6",
} as const;

export function Icon({ name, className = "size-5" }: { name: keyof typeof paths; className?: string }) {
  return <svg className={className} viewBox="0 0 24 24" fill="none" stroke="currentColor"
    strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={paths[name]} /></svg>;
}
