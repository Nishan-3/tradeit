import { Link } from "react-router";
import type { ReactNode } from "react";

export function Navbar({ accountActions }: { accountActions?: ReactNode }) {
  return (
    <header className="border-b border-line bg-white">
      <nav aria-label="Main" className="mx-auto flex min-h-18 max-w-6xl flex-wrap items-center gap-x-7 gap-y-2 px-5 py-3 sm:px-8">
        <Link to="/" className="flex items-center gap-2.5 text-xl font-extrabold tracking-tight">
          <span aria-hidden="true" className="grid size-9 place-items-center rounded-xl bg-brand text-xl text-white">⇄</span>
          TradeIt
        </Link>
        <Link to="/" className="text-sm font-semibold text-brand hover:underline">Marketplace</Link>
        {accountActions && <div className="ml-auto">{accountActions}</div>}
      </nav>
    </header>
  );
}
