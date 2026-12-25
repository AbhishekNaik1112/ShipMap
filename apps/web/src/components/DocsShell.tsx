import type { ReactNode } from "react";
import Link from "next/link";
import { BookOpen, ChevronDown, Printer, Type } from "lucide-react";
import { DocsSerifSync } from "./DocsSerifSync";
import type { CurriculumData } from "@/lib/types";

interface DocsShellProps {
  curriculum: CurriculumData;
  currentPath: string;
  breadcrumbs: Array<{ label: string; href?: string }>;
  children: ReactNode;
}

function SidebarNav({
  curriculum,
  currentPath,
}: {
  curriculum: CurriculumData;
  currentPath: string;
}) {
  const projectsByTrack = new Map<string, typeof curriculum.projects>();
  for (const p of curriculum.projects) {
    const list = projectsByTrack.get(p.track_id) ?? [];
    list.push(p);
    projectsByTrack.set(p.track_id, list);
  }

  return (
    <nav aria-label="Pure Docs navigation" className="space-y-5 text-xs">
      <div>
        <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
          Overview
        </div>
        <ul className="mt-1.5 space-y-1">
          <li>
            <Link
              href="/docs"
              className={`block rounded-[4px] px-2 py-1 ${
                currentPath === "/docs"
                  ? "bg-accent-subtle font-semibold text-accent"
                  : "text-ink-secondary hover:bg-subtle hover:text-ink"
              }`}
            >
              Documentation Index
            </Link>
          </li>
          <li>
            <Link
              href="/docs/sources"
              className={`block rounded-[4px] px-2 py-1 ${
                currentPath === "/docs/sources"
                  ? "bg-accent-subtle font-semibold text-accent"
                  : "text-ink-secondary hover:bg-subtle hover:text-ink"
              }`}
            >
              Human Sources &amp; ISBNs ({curriculum.sources.length})
            </Link>
          </li>
        </ul>
      </div>

      <div>
        <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
          Tracks &amp; Projects
        </div>
        <ul className="mt-1.5 space-y-2">
          {curriculum.tracks.map((track) => {
            const trackHref = `/docs/tracks/${track.id}`;
            const trackProjects = projectsByTrack.get(track.id) ?? [];
            return (
              <li key={track.id}>
                <a
                  href={trackHref}
                  className={`flex items-baseline gap-1.5 rounded-[4px] px-2 py-1 ${
                    currentPath === trackHref
                      ? "bg-accent-subtle font-semibold text-accent"
                      : "text-ink-secondary hover:bg-subtle hover:text-ink"
                  }`}
                >
                  <span className="font-mono text-[10px] tabular-nums text-ink-muted">
                    {track.number}
                  </span>
                  <span>{track.title}</span>
                </a>
                {trackProjects.length > 0 && (
                  <ul className="ml-3 mt-1 space-y-0.5 border-l border-hairline pl-2">
                    {trackProjects.map((proj) => {
                      const projHref = `/docs/projects/${proj.id}`;
                      const isProjActive = currentPath === projHref;
                      return (
                        <li key={proj.id}>
                          <a
                            href={projHref}
                            className={`block rounded-[4px] px-2 py-1 ${
                              isProjActive
                                ? "bg-accent-subtle font-semibold text-accent"
                                : "text-ink-muted hover:bg-subtle hover:text-ink"
                            }`}
                          >
                            {proj.title}
                          </a>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      </div>

      <div>
        <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
          Concepts ({curriculum.concepts.length})
        </div>
        <ul className="mt-1.5 space-y-0.5">
          {curriculum.concepts.map((c) => {
            const href = `/docs/concepts/${c.id}`;
            return (
              <li key={c.id}>
                <a
                  href={href}
                  className={`block rounded-[4px] px-2 py-1 ${
                    currentPath === href
                      ? "bg-accent-subtle font-semibold text-accent"
                      : "text-ink-muted hover:bg-subtle hover:text-ink"
                  }`}
                >
                  {c.title}
                </a>
              </li>
            );
          })}
        </ul>
      </div>
    </nav>
  );
}

export function DocsShell({
  curriculum,
  currentPath,
  breadcrumbs,
  children,
}: DocsShellProps) {
  return (
    <div className="docs-shell min-h-screen bg-canvas text-ink">
      <DocsSerifSync />

      {/* Docs sub-header: Zero-JS CSS :has(#docs-serif-toggle:checked) control + breadcrumbs */}
      <div className="no-print border-b border-hairline bg-surface">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          <nav aria-label="Breadcrumb" className="flex flex-wrap items-center gap-1.5 text-xs text-ink-muted">
            <Link
              href="/docs"
              className="inline-flex items-center gap-1 font-medium text-ink-secondary hover:text-ink"
            >
              <BookOpen className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
              <span>Pure Docs</span>
            </Link>
            {breadcrumbs.map((crumb) => (
              <span key={crumb.label} className="inline-flex items-center gap-1.5">
                <span aria-hidden="true">/</span>
                {crumb.href ? (
                  <a href={crumb.href} className="hover:text-ink">
                    {crumb.label}
                  </a>
                ) : (
                  <span className="font-medium text-ink">{crumb.label}</span>
                )}
              </span>
            ))}
          </nav>

          <div className="flex items-center gap-2">
            <input
              type="checkbox"
              id="docs-serif-toggle"
              className="sr-only"
            />
            <label
              htmlFor="docs-serif-toggle"
              className="docs-serif-label inline-flex cursor-pointer select-none items-center gap-1.5 rounded-[6px] border border-hairline bg-canvas px-2.5 py-1 text-xs font-medium text-ink-secondary hover:border-border-strong hover:text-ink"
            >
              <Type className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Serif Reading</span>
            </label>
            <span className="hidden items-center gap-1 rounded-[6px] border border-hairline bg-canvas px-2.5 py-1 font-mono text-[11px] text-ink-muted sm:inline-flex">
              <Printer className="h-3 w-3" aria-hidden="true" />
              <span>Print-ready</span>
            </span>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {/* Zero-JS Mobile Sidebar */}
        <details className="docs-mobile-nav no-print mb-5 rounded-[8px] border border-hairline bg-surface lg:hidden">
          <summary className="flex cursor-pointer list-none items-center justify-between px-3.5 py-2.5 text-xs font-semibold text-ink">
            <span>Curriculum Navigation</span>
            <ChevronDown className="h-4 w-4 text-ink-muted" aria-hidden="true" />
          </summary>
          <div className="border-t border-hairline p-3.5">
            <SidebarNav curriculum={curriculum} currentPath={currentPath} />
          </div>
        </details>

        <div className="grid gap-8 lg:grid-cols-12">
          <aside
            data-docs-sidebar
            className="no-print hidden lg:col-span-3 lg:block"
          >
            <div className="sticky top-6 max-h-[calc(100vh-3rem)] overflow-y-auto rounded-[8px] border border-hairline bg-surface p-4">
              <SidebarNav curriculum={curriculum} currentPath={currentPath} />
            </div>
          </aside>

          <article className="docs-prose min-w-0 lg:col-span-9">
            {children}
          </article>
        </div>
      </div>
    </div>
  );
}
