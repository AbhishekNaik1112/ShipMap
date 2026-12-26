import Link from "next/link";
import { isAuth0Configured } from "@/lib/auth0";
import { AccountSyncDialog } from "./AccountSyncDialog";
import { CommandSearch } from "./CommandSearch";
import { ShipMapLogo } from "./ShipMapLogo";
import { SiteNavLinks } from "./SiteNavLinks";
import { ThemeToggle } from "./ThemeToggle";
import type { SearchEntry } from "@/lib/types";

interface SiteHeaderProps {
  searchEntries: SearchEntry[];
}

export function SiteHeader({ searchEntries }: SiteHeaderProps) {
  const auth0Configured = isAuth0Configured();

  return (
    <header
      data-site-header
      className="no-print border-b border-hairline bg-surface"
    >
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-2.5 sm:px-6">
        <div className="flex min-w-0 flex-wrap items-center gap-2 sm:gap-4">
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-[6px] text-sm font-semibold tracking-tight text-ink hover:text-accent"
          >
            <ShipMapLogo className="h-5 w-5 shrink-0 text-ink" />
            <span>ShipMap</span>
          </Link>
          <SiteNavLinks />
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <CommandSearch entries={searchEntries} />
          <AccountSyncDialog auth0Configured={auth0Configured} />
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
