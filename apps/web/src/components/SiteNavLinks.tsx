"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookText, Layers, Scale, Terminal } from "lucide-react";

export function SiteNavLinks() {
  const pathname = usePathname() || "/";
  const isDocs = pathname === "/docs" || pathname.startsWith("/docs/");
  const isStudio = pathname === "/studio" || pathname.startsWith("/studio/");
  const isReview = pathname === "/review" || pathname.startsWith("/review/");
  const isPrinciples = pathname === "/principles" || pathname.startsWith("/principles/");
  const isAdmin = pathname === "/admin" || pathname.startsWith("/admin/");
  const isExplorer = !isDocs && !isStudio && !isReview && !isPrinciples && !isAdmin;

  return (
    <nav
      aria-label="Primary navigation"
      className="flex flex-wrap items-center gap-1"
    >
      <Link
        href="/"
        aria-current={isExplorer ? "page" : undefined}
        className={`inline-flex items-center gap-1.5 rounded-[6px] px-2 py-1 text-xs font-medium transition-colors sm:px-2.5 ${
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
        className={`inline-flex items-center gap-1.5 rounded-[6px] px-2 py-1 text-xs font-medium transition-colors sm:px-2.5 ${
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
        className={`inline-flex items-center gap-1.5 rounded-[6px] px-2 py-1 text-xs font-medium transition-colors sm:px-2.5 ${
          isStudio
            ? "bg-accent-subtle text-accent"
            : "text-ink-secondary hover:bg-subtle hover:text-ink"
        }`}
      >
        <Terminal className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Studio</span>
      </Link>
      <Link
        href="/review"
        aria-current={isReview ? "page" : undefined}
        className={`inline-flex items-center gap-1.5 rounded-[6px] px-2 py-1 text-xs font-medium transition-colors sm:px-2.5 ${
          isReview
            ? "bg-accent-subtle text-accent"
            : "text-ink-secondary hover:bg-subtle hover:text-ink"
        }`}
      >
        <Layers className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Review</span>
      </Link>
      <Link
        href="/principles"
        aria-current={isPrinciples ? "page" : undefined}
        className={`inline-flex items-center gap-1.5 rounded-[6px] px-2 py-1 text-xs font-medium transition-colors sm:px-2.5 ${
          isPrinciples
            ? "bg-accent-subtle text-accent"
            : "text-ink-secondary hover:bg-subtle hover:text-ink"
        }`}
      >
        <Scale className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Principles</span>
      </Link>
    </nav>
  );
}
