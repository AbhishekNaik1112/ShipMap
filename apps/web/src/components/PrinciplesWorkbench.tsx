"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  ExternalLink,
  Lightbulb,
  Scale,
  Search,
  X,
} from "lucide-react";
import type { EngineeringPrinciple, PrincipleCategory } from "@/lib/types";

interface PrinciplesWorkbenchProps {
  principles: EngineeringPrinciple[];
  trackTitlesById: Record<string, string>;
}

const CATEGORY_META: Array<{
  id: "all" | PrincipleCategory;
  label: string;
}> = [
  { id: "all", label: "All Principles" },
  { id: "solid", label: "SOLID" },
  { id: "code_craft", label: "Code Craft" },
  { id: "architecture", label: "Architecture" },
  { id: "reliability_security", label: "Reliability & Security" },
];

function getCategoryLabel(category: PrincipleCategory): string {
  return (
    CATEGORY_META.find((c) => c.id === category)?.label ?? category
  );
}

export function PrinciplesWorkbench({
  principles,
  trackTitlesById,
}: PrinciplesWorkbenchProps) {
  const [selectedCategory, setSelectedCategory] = useState<
    "all" | PrincipleCategory
  >("all");
  const [query, setQuery] = useState("");

  const categoryCounts = useMemo(() => {
    const counts: Record<"all" | PrincipleCategory, number> = {
      all: principles.length,
      solid: 0,
      code_craft: 0,
      architecture: 0,
      reliability_security: 0,
    };
    for (const p of principles) {
      counts[p.category] = (counts[p.category] ?? 0) + 1;
    }
    return counts;
  }, [principles]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return principles.filter((p) => {
      if (selectedCategory !== "all" && p.category !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      const haystack = [
        p.id,
        p.acronym,
        p.title,
        p.one_liner,
        p.plain_english,
        p.layman_analogy,
        ...p.when_to_apply,
        ...p.anti_patterns,
        p.source_citation,
      ]
        .join(" ")
        .toLowerCase();
      return haystack.includes(q);
    });
  }, [principles, selectedCategory, query]);

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      {/* Header */}
      <header className="space-y-3 border-b border-hairline pb-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-2 font-mono text-xs font-semibold uppercase tracking-wider text-accent">
            <Scale className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Core Software Design &amp; Systems Heuristics</span>
          </div>
          <span className="rounded-[4px] border border-hairline bg-surface px-2 py-0.5 font-mono text-xs tabular-nums text-ink-secondary">
            {filtered.length} of {principles.length} principles
          </span>
        </div>

        <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
          Engineering Principles
        </h1>
        <p className="max-w-3xl text-sm leading-relaxed text-ink-secondary">
          The timeless design rules every applied software and AI engineer leans
          on—SOLID, DRY, KISS, YAGNI, Law of Demeter, Idempotency, CAP, and
          Defense in Depth. Each principle pairs plain-English intuition with
          concrete code examples, human primary sources, and explicit warnings
          on when over-applying it hurts.
        </p>

        {/* Filter + Search Controls */}
        <div className="flex flex-col gap-3 pt-1 lg:flex-row lg:items-center lg:justify-between">
          <div
            role="group"
            aria-label="Filter principles by category"
            className="flex flex-wrap items-center gap-1.5"
          >
            {CATEGORY_META.map((cat) => {
              const active = selectedCategory === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedCategory(cat.id)}
                  className={`inline-flex items-center gap-1.5 rounded-[6px] border px-2.5 py-1.5 text-xs font-medium transition-colors ${
                    active
                      ? "border-accent bg-accent-subtle text-accent"
                      : "border-hairline bg-surface text-ink-secondary hover:border-border-strong hover:text-ink"
                  }`}
                >
                  <span>{cat.label}</span>
                  <span className="font-mono text-[11px] tabular-nums opacity-80">
                    {categoryCounts[cat.id]}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="relative w-full lg:w-72">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search SRP, DRY, CAP, Demeter..."
              aria-label="Filter engineering principles"
              className="w-full rounded-[6px] border border-hairline bg-surface py-1.5 pl-8 pr-8 text-xs text-ink placeholder:text-ink-muted focus:border-accent focus:outline-none"
            />
            {query ? (
              <button
                type="button"
                aria-label="Clear principles search"
                onClick={() => setQuery("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 rounded-[4px] p-0.5 text-ink-muted hover:text-ink"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            ) : null}
          </div>
        </div>

        {/* Quick Jump Strip */}
        {filtered.length > 0 ? (
          <nav
            aria-label="Quick jump to principles"
            className="flex flex-wrap items-center gap-1.5 pt-1"
          >
            <span className="mr-1 font-mono text-[11px] font-medium uppercase tracking-wider text-ink-muted">
              Jump:
            </span>
            {filtered.map((p) => (
              <a
                key={p.id}
                href={`#${p.id}`}
                className="rounded-[4px] border border-hairline bg-surface px-2 py-0.5 font-mono text-[11px] text-ink-secondary transition-colors hover:border-accent hover:text-accent"
              >
                {p.acronym}
              </a>
            ))}
          </nav>
        ) : null}
      </header>

      {/* Principle Cards */}
      {filtered.length === 0 ? (
        <section className="rounded-[8px] border border-hairline bg-surface p-6 text-center">
          <p className="text-sm font-medium text-ink">
            No engineering principles matched your filter.
          </p>
          <button
            type="button"
            onClick={() => {
              setSelectedCategory("all");
              setQuery("");
            }}
            className="mt-3 inline-flex items-center rounded-[6px] border border-hairline bg-canvas px-3 py-1.5 text-xs font-medium text-ink-secondary hover:border-border-strong hover:text-ink"
          >
            Reset Filters
          </button>
        </section>
      ) : (
        <div className="space-y-5">
          {filtered.map((p) => (
            <article
              key={p.id}
              id={p.id}
              className="scroll-mt-20 space-y-4 rounded-[8px] border border-hairline bg-surface p-4 sm:p-5"
            >
              {/* Card Header */}
              <div className="space-y-1.5 border-b border-hairline pb-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-[4px] border border-accent/40 bg-accent-subtle px-2 py-0.5 font-mono text-xs font-semibold text-accent">
                      {p.acronym}
                    </span>
                    <span className="rounded-[4px] border border-hairline bg-canvas px-2 py-0.5 font-mono text-[11px] text-ink-secondary">
                      {getCategoryLabel(p.category)}
                    </span>
                  </div>
                  <span className="font-mono text-[11px] tabular-nums text-ink-muted">
                    #{String(p.sort_order).padStart(2, "0")}
                  </span>
                </div>

                <h2 className="text-lg font-semibold tracking-tight text-ink sm:text-xl">
                  {p.title}
                </h2>
                <p className="text-xs font-medium leading-relaxed text-ink sm:text-sm">
                  {p.one_liner}
                </p>
              </div>

              {/* Plain English + Analogy */}
              <div className="rounded-[6px] border border-hairline bg-canvas p-3.5 space-y-2">
                <div className="flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-accent">
                  <Lightbulb className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>In Plain English</span>
                </div>
                <p className="text-xs leading-relaxed text-ink-secondary sm:text-sm">
                  {p.plain_english}
                </p>
                <p className="rounded-[4px] border border-hairline bg-surface px-3 py-2 text-xs leading-relaxed text-ink-secondary">
                  <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                    Everyday analogy:{" "}
                  </span>
                  {p.layman_analogy}
                </p>
              </div>

              {/* When to Apply vs Over-Application */}
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <div className="rounded-[6px] border border-hairline bg-canvas p-3.5 space-y-2">
                  <div className="flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-pass">
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>When to Apply</span>
                  </div>
                  <ul className="space-y-1.5 text-xs leading-relaxed text-ink-secondary">
                    {p.when_to_apply.map((item) => (
                      <li key={item} className="flex items-start gap-2">
                        <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-pass" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="rounded-[6px] border border-hairline bg-canvas p-3.5 space-y-2">
                  <div className="flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-warn">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                    <span>Over-Application &amp; Pitfalls</span>
                  </div>
                  <ul className="space-y-1.5 text-xs leading-relaxed text-ink-secondary">
                    {p.anti_patterns.map((item) => (
                      <li key={item} className="flex items-start gap-2">
                        <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-warn" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* Avoid vs Prefer Code Comparison */}
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                <div className="min-w-0 rounded-[6px] border border-fail/30 bg-canvas">
                  <div className="border-b border-hairline px-3 py-1.5 font-mono text-[11px] font-semibold text-fail">
                    Avoid
                  </div>
                  <pre className="overflow-x-auto p-3 font-mono text-xs leading-relaxed text-ink-secondary">
                    <code>{p.bad_code}</code>
                  </pre>
                </div>

                <div className="min-w-0 rounded-[6px] border border-pass/30 bg-canvas">
                  <div className="border-b border-hairline px-3 py-1.5 font-mono text-[11px] font-semibold text-pass">
                    Prefer
                  </div>
                  <pre className="overflow-x-auto p-3 font-mono text-xs leading-relaxed text-ink">
                    <code>{p.good_code}</code>
                  </pre>
                </div>
              </div>

              {/* Footer: Source & Related Tracks */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-3 text-xs">
                <a
                  href={p.source_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-w-0 items-center gap-1.5 text-ink-secondary transition-colors hover:text-accent"
                >
                  <BookOpen className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">{p.source_citation}</span>
                  <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
                </a>

                {p.related_tracks.length > 0 ? (
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="font-mono text-[10px] uppercase tracking-wider text-ink-muted">
                      Applied in:
                    </span>
                    {p.related_tracks.map((trackId) => (
                      <Link
                        key={trackId}
                        href={`/docs/tracks/${trackId}`}
                        className="rounded-[4px] border border-hairline bg-canvas px-2 py-0.5 font-mono text-[11px] text-ink-secondary hover:border-accent hover:text-accent"
                      >
                        {trackTitlesById[trackId] ?? trackId}
                      </Link>
                    ))}
                  </div>
                ) : null}
              </div>
            </article>
          ))}
        </div>
      )}
    </main>
  );
}
