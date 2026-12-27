"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import * as Dialog from "@radix-ui/react-dialog";
import {
  BookOpen,
  Compass,
  FileCode2,
  FolderGit2,
  Lightbulb,
  Scale,
  Search,
  X,
} from "lucide-react";
import type { SearchEntry } from "@/lib/types";

interface CommandSearchProps {
  entries: SearchEntry[];
}

const KIND_LABELS: Record<SearchEntry["kind"], string> = {
  track: "Track",
  project: "Project",
  exercise: "Exercise",
  concept: "Concept",
  source: "Source",
  principle: "Principle",
};

function KindIcon({ kind }: { kind: SearchEntry["kind"] }) {
  switch (kind) {
    case "track":
      return <Compass className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />;
    case "project":
      return <FolderGit2 className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />;
    case "exercise":
      return <FileCode2 className="h-3.5 w-3.5 shrink-0 text-ink-secondary" aria-hidden="true" />;
    case "concept":
      return <Lightbulb className="h-3.5 w-3.5 shrink-0 text-ink-secondary" aria-hidden="true" />;
    case "source":
      return <BookOpen className="h-3.5 w-3.5 shrink-0 text-ink-secondary" aria-hidden="true" />;
    case "principle":
      return <Scale className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />;
  }
}

export function CommandSearch({ entries }: CommandSearchProps) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    function handleGlobalKeyDown(event: KeyboardEvent) {
      if (event.isComposing) return;
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((prev) => !prev);
      }
    }
    window.addEventListener("keydown", handleGlobalKeyDown);
    return () => window.removeEventListener("keydown", handleGlobalKeyDown);
  }, []);

  const results = useMemo(() => {
    const trimmed = query.trim().toLowerCase();
    if (!trimmed) {
      return entries.slice(0, 14);
    }
    const terms = trimmed.split(/\s+/).filter(Boolean);
    return entries
      .filter((entry) => {
        const haystack =
          `${entry.title} ${entry.subtitle} ${entry.keywords} ${entry.kind}`.toLowerCase();
        return terms.every((term) => haystack.includes(term));
      })
      .slice(0, 20);
  }, [entries, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, open]);

  function navigateTo(href: string) {
    setOpen(false);
    setQuery("");
    router.push(href);
  }

  function handleInputKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((prev) =>
        results.length === 0 ? 0 : (prev + 1) % results.length
      );
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((prev) =>
        results.length === 0 ? 0 : (prev - 1 + results.length) % results.length
      );
    } else if (event.key === "Enter" && results[activeIndex]) {
      event.preventDefault();
      navigateTo(results[activeIndex].href);
    }
  }

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger asChild>
        <button
          type="button"
          aria-label="Search curriculum (Command+K or Ctrl+K)"
          className="inline-flex h-8 items-center gap-2 rounded-[6px] border border-hairline bg-surface px-2.5 text-xs text-ink-secondary transition-colors hover:border-border-strong hover:text-ink"
        >
          <Search className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="hidden sm:inline">Search</span>
          <kbd className="hidden rounded-[4px] border border-hairline bg-subtle px-1.5 py-0.5 font-mono text-[10px] text-ink-muted md:inline">
            Ctrl+K
          </kbd>
        </button>
      </Dialog.Trigger>

      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50" />
        <Dialog.Content
          aria-describedby={undefined}
          onOpenAutoFocus={(e) => {
            e.preventDefault();
            inputRef.current?.focus();
          }}
          className="fixed left-1/2 top-[12vh] z-50 w-[calc(100vw-1.5rem)] max-w-2xl -translate-x-1/2 rounded-[8px] border border-border-strong bg-surface text-ink shadow-lg"
        >
          <div className="flex items-center justify-between border-b border-hairline px-3 py-2.5">
            <Dialog.Title className="sr-only">
              Search ShipMap Curriculum
            </Dialog.Title>
            <div className="flex flex-1 items-center gap-2.5">
              <Search
                className="h-4 w-4 shrink-0 text-ink-muted"
                aria-hidden="true"
              />
              <input
                ref={inputRef}
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={handleInputKeyDown}
                placeholder="Search tracks, projects, exercises, concepts, ISBNs..."
                aria-label="Search tracks, projects, exercises, concepts, and sources"
                className="w-full bg-transparent text-sm text-ink placeholder:text-ink-muted focus:outline-none"
              />
            </div>
            <Dialog.Close asChild>
              <button
                type="button"
                aria-label="Close search dialog"
                className="ml-2 inline-flex h-7 w-7 items-center justify-center rounded-[6px] border border-hairline text-ink-secondary hover:bg-subtle hover:text-ink"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </Dialog.Close>
          </div>

          <div
            role="listbox"
            aria-label="Search results"
            className="max-h-[56vh] overflow-y-auto p-1.5"
          >
            {results.length === 0 ? (
              <div className="px-3 py-8 text-center text-sm text-ink-muted">
                No matching tracks, projects, exercises, concepts, or sources.
              </div>
            ) : (
              results.map((entry, idx) => {
                const isActive = idx === activeIndex;
                return (
                  <button
                    key={entry.id}
                    type="button"
                    role="option"
                    aria-selected={isActive}
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => navigateTo(entry.href)}
                    className={`flex w-full items-start justify-between gap-3 rounded-[6px] px-3 py-2 text-left transition-colors ${
                      isActive
                        ? "bg-accent-subtle text-ink"
                        : "text-ink hover:bg-subtle"
                    }`}
                  >
                    <div className="flex min-w-0 items-start gap-2.5">
                      <span className="mt-0.5">
                        <KindIcon kind={entry.kind} />
                      </span>
                      <div className="min-w-0">
                        <div className="truncate text-sm font-medium text-ink">
                          {entry.title}
                        </div>
                        <div className="truncate text-xs text-ink-secondary">
                          {entry.subtitle}
                        </div>
                      </div>
                    </div>
                    <span className="shrink-0 rounded-[4px] border border-hairline bg-canvas px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wide text-ink-muted">
                      {KIND_LABELS[entry.kind]}
                    </span>
                  </button>
                );
              })
            )}
          </div>

          <div className="flex items-center justify-between border-t border-hairline px-3 py-2 text-[11px] text-ink-muted">
            <span>Enter to open · Arrows to navigate</span>
            <span className="tabular-nums">{results.length} shown</span>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
