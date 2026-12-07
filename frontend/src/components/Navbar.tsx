import { Link, NavLink } from "react-router";
import type { ReactNode } from "react";
import { useAuth } from "../auth/AuthContext";
import { messagesPath } from "../auth/paths";
import { createListingPath } from "../listings/paths";
import { Icon } from "./Icon";
import { MarketplaceSearch } from "./MarketplaceSearch";

export function Navbar({ accountActions }: { accountActions?: ReactNode }) {
  const { session } = useAuth();
  return (
    <header className="relative z-20 border-b border-line bg-surface">
      <a href="#main-content" className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded-control focus:bg-white focus:px-4 focus:py-3">Skip to content</a>
      <nav aria-label="Main" className="mx-auto grid max-w-[88rem] grid-cols-[auto_1fr] items-center gap-x-3 gap-y-3 px-4 py-3 sm:px-8 md:grid-cols-[auto_minmax(0,1fr)_auto] md:gap-x-6 lg:px-10">
        <Link to="/" aria-label="Marketplace" className="flex w-fit items-center gap-2 text-xl font-extrabold tracking-tight">
          <span className="grid size-9 place-items-center rounded-control bg-brand text-white"><Icon name="swap" /></span>
          TradeIt
        </Link>
        <div className="col-span-2 row-start-2 md:col-span-1 md:col-start-2 md:row-start-1 md:mx-auto md:w-full md:max-w-lg"><MarketplaceSearch /></div>
        <div className="col-start-2 row-start-1 flex min-w-0 items-center justify-end gap-1.5 sm:gap-3 md:col-start-3">
          {session.status === "signed-in" && (
            <>
              <NavLink to={messagesPath} aria-label="Messages"
                className={({ isActive }) => `button button-quiet shrink-0 px-2.5 ${isActive ? "bg-accent text-brand" : ""}`}>
                <Icon name="message" /><span className="hidden lg:inline">Messages</span>
              </NavLink>
              <Link to={createListingPath} aria-label="Create listing" className="button button-primary shrink-0 px-2.5 lg:px-4">
                <Icon name="plus" className="size-4" /><span className="lg:hidden">List</span><span className="hidden lg:inline">Create Listing</span>
              </Link>
            </>
          )}
          {accountActions}
        </div>
      </nav>
    </header>
  );
}
