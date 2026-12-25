"use client";

import Link from "next/link";
import { BookOpen, ExternalLink, FileText, Globe } from "lucide-react";
import { studioDb, useLiveQuery } from "@/lib/studio-db";
import type { PdfOpenTarget } from "@/lib/studio-types";
import type { Concept, SourceEntry } from "@/lib/types";

interface ConceptsTabProps {
  concepts: Concept[];
  sourcesById: Record<string, SourceEntry>;
  onOpenPdf: (target: PdfOpenTarget) => void;
}

function isSafeExternalUrl(url: string | undefined): url is string {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:";
  } catch {
    return false;
  }
}

export function ConceptsTab({
  concepts,
  sourcesById,
  onOpenPdf,
}: ConceptsTabProps) {
  const attachedSourceIds = useLiveQuery(
    async () => {
      const bindings = await studioDb.pdfBindings.toArray();
      return bindings.map((b) => b.sourceId);
    },
    [],
    [] as string[]
  );
  const attachedSet = new Set(attachedSourceIds);

  if (concepts.length === 0) {
    return (
      <div className="rounded-[6px] border border-hairline bg-canvas p-4 text-xs text-ink-muted">
        No concepts linked to this exercise.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {concepts.map((concept) => (
        <section
          key={concept.id}
          aria-label={concept.title}
          className="min-w-0 rounded-[8px] border border-hairline bg-canvas p-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <h3 className="text-sm font-semibold text-ink">
                {concept.title}
              </h3>
              <p className="mt-1.5 break-words text-xs leading-relaxed text-ink-secondary">
                {concept.definition}
              </p>
            </div>
            <Link
              href={`/docs/concepts/${concept.id}`}
              className="inline-flex shrink-0 items-center gap-1 rounded-[4px] border border-hairline bg-surface px-2 py-1 font-mono text-[11px] text-accent hover:border-border-strong"
            >
              <span>Concept Docs</span>
              <ExternalLink className="h-3 w-3 shrink-0" aria-hidden="true" />
            </Link>
          </div>

          {concept.tags.length > 0 ? (
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {concept.tags.map((tag) => (
                <span
                  key={tag}
                  className="rounded-[4px] border border-hairline bg-subtle px-1.5 py-0.5 font-mono text-[10px] text-ink-muted"
                >
                  {tag}
                </span>
              ))}
            </div>
          ) : null}

          <div className="mt-3.5 space-y-2 border-t border-hairline pt-3">
            <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
              Vetted Human Sources ({concept.sources.length})
            </div>

            <div className="space-y-2">
              {concept.sources.map((ref) => {
                const src = sourcesById[ref.source_id];
                const candidateUrl = ref.url ?? src?.url;
                const safeUrl = isSafeExternalUrl(candidateUrl)
                  ? candidateUrl
                  : null;
                const isBook = src?.type === "book";
                const isAttached = attachedSet.has(ref.source_id);

                if (isBook && src) {
                  return (
                    <div
                      key={`${concept.id}-${ref.source_id}-${ref.section}`}
                      className="rounded-[6px] border border-hairline bg-surface p-3 text-xs"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 flex-1 space-y-1">
                          <div className="flex flex-wrap items-center gap-1.5 font-medium text-ink">
                            <BookOpen
                              className="h-3.5 w-3.5 shrink-0 text-accent"
                              aria-hidden="true"
                            />
                            <span className="break-words">{src.title}</span>
                          </div>
                          <div className="text-[11px] text-ink-secondary">
                            Section: <span className="text-ink">{ref.section}</span>
                          </div>
                          <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] text-ink-muted">
                            <span>{src.authors.join(", ")}</span>
                            {src.publisher ? <span>· {src.publisher}</span> : null}
                            {src.isbn ? (
                              <span className="tabular-nums">· ISBN {src.isbn}</span>
                            ) : null}
                          </div>
                        </div>

                        {isAttached ? (
                          <span className="shrink-0 rounded-[4px] border border-pass/40 bg-subtle px-1.5 py-0.5 font-mono text-[10px] text-pass">
                            PDF Attached
                          </span>
                        ) : null}
                      </div>

                      <div className="mt-2.5 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            onOpenPdf({
                              sourceId: ref.source_id,
                              sectionHint: ref.section,
                            })
                          }
                          className="inline-flex items-center gap-1.5 rounded-[6px] border border-accent/40 bg-accent-subtle px-2.5 py-1 text-[11px] font-medium text-accent transition-colors hover:border-accent"
                        >
                          <FileText
                            className="h-3.5 w-3.5 shrink-0"
                            aria-hidden="true"
                          />
                          <span>Open in BYO-PDF Drawer</span>
                        </button>

                        {safeUrl ? (
                          <a
                            href={safeUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-[6px] border border-hairline bg-canvas px-2.5 py-1 text-[11px] text-ink-secondary hover:border-border-strong hover:text-ink"
                          >
                            <span>Publisher Link</span>
                            <ExternalLink
                              className="h-3 w-3 shrink-0"
                              aria-hidden="true"
                            />
                          </a>
                        ) : null}
                      </div>
                    </div>
                  );
                }

                return (
                  <div
                    key={`${concept.id}-${ref.source_id}-${ref.section}`}
                    className="flex flex-wrap items-start justify-between gap-2 rounded-[6px] border border-hairline bg-surface p-2.5 text-xs"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex items-start gap-1.5">
                        <Globe
                          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent"
                          aria-hidden="true"
                        />
                        <div className="min-w-0 break-words">
                          <span className="font-medium text-ink">
                            {src?.title ?? ref.source_id}
                          </span>
                          <span className="text-ink-secondary">
                            {" "}
                            — {ref.section}
                          </span>
                        </div>
                      </div>
                      {src ? (
                        <div className="pl-5 font-mono text-[10px] text-ink-muted">
                          {src.type.toUpperCase()} · {src.authors.join(", ")} (
                          <span className="tabular-nums">{src.year}</span>)
                        </div>
                      ) : null}
                    </div>

                    {safeUrl ? (
                      <a
                        href={safeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex shrink-0 items-center gap-1 rounded-[4px] border border-hairline bg-canvas px-2 py-1 text-[11px] text-accent hover:border-border-strong"
                      >
                        <span>Open Source</span>
                        <ExternalLink
                          className="h-3 w-3 shrink-0"
                          aria-hidden="true"
                        />
                      </a>
                    ) : null}
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      ))}
    </div>
  );
}
