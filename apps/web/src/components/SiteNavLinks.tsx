"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookText, Terminal } from "lucide-react";

export function SiteNavLinks() {
  const pathname = usePathname() || "/";
  const isDocs = pathname === "/docs" || pathname.startsWith("/docs/");
  const isStudio = pathname === "/studio" || pathname.startsWith("/studio/");
  const isExplorer = !isDocs && !isStudio;

  return (
    <nav aria-label="Primary navigation" className="flex items-center gap-1">
      <Link
        href="/"
        aria-current={isExplorer ? "page" : undefined}
        className={`inline-flex items-center gap-1.5 rounded-[6px] px-2.5 py-1 text-xs font-medium transition-colors ${
          isExplorer
            ? "bg-accent-subtle text-accent"
            : "text-ink-secondary hover:bg-subtle hover:text-ink"
        }`}
      >
        <span>Explorer</span>
      </Link>
      <Link
        href="/docs"
        aria-current={isDocs ? "page" : undefined}
        className={`inline-flex items-center gap-1.5 rounded-[6px] px-2.5 py-1 text-xs font-medium transition-colors ${
          isDocs
            ? "bg-accent-subtle text-accent"
            : "text-ink-secondary hover:bg-subtle hover:text-ink"
        }`}
      >
        <BookText className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Pure Docs</span>
      </Link>
      <Link
        href="/studio"
        aria-current={isStudio ? "page" : undefined}
        className={`inline-flex items-center gap-1.5 rounded-[6px] px-2.5 py-1 text-xs font-medium transition-colors ${
          isStudio
            ? "bg-accent-subtle text-accent"
            : "text-ink-secondary hover:bg-subtle hover:text-ink"
        }`}
      >
        <Terminal className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Studio</span>
      </Link>
    </nav>
  );
}
