import Link from "next/link";
import { BookOpen, ChevronDown } from "lucide-react";
import type { Concept, SourceEntry } from "@/lib/types";

interface ConceptQuizPreviewProps {
  concepts: Concept[];
  sourcesById: Record<string, SourceEntry>;
}

export function ConceptQuizPreview({
  concepts,
  sourcesById,
}: ConceptQuizPreviewProps) {
  return (
    <div className="space-y-4">
      {concepts.map((concept) => (
        <div
          key={concept.id}
          className="min-w-0 rounded-[8px] border border-hairline bg-canvas p-4"
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0 flex-1">
              <h4 className="text-sm font-semibold text-ink">{concept.title}</h4>
              <p className="mt-1 break-words text-xs leading-relaxed text-ink-secondary">
                {concept.definition}
              </p>
            </div>
            <Link
              href={`/docs/concepts/${concept.id}`}
              className="shrink-0 rounded-[4px] border border-hairline bg-surface px-2 py-1 font-mono text-[11px] text-accent hover:border-border-strong"
            >
              Concept Docs
            </Link>
          </div>

          <div className="mt-3 flex min-w-0 flex-wrap gap-2">
            {concept.sources.map((ref) => {
              const src = sourcesById[ref.source_id];
              const targetUrl = ref.url ?? src?.url;
              return (
                <span
                  key={`${concept.id}-${ref.source_id}-${ref.section}`}
                  className="inline-flex max-w-full items-start gap-1.5 whitespace-normal break-words rounded-[4px] border border-hairline bg-surface px-2 py-1 text-[11px] leading-snug text-ink-secondary"
                >
                  <BookOpen className="mt-0.5 h-3 w-3 shrink-0 text-accent" aria-hidden="true" />
                  {targetUrl ? (
                    <a
                      href={targetUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-w-0 whitespace-normal break-words underline decoration-hairline underline-offset-2 hover:text-ink"
                    >
                      {src?.title ?? ref.source_id} — {ref.section}
                    </a>
                  ) : (
                    <span className="min-w-0 whitespace-normal break-words">
                      {src?.title ?? ref.source_id} — {ref.section}
                    </span>
                  )}
                </span>
              );
            })}
          </div>

          <div className="mt-3 space-y-2 border-t border-hairline pt-3">
            <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
              Diagnostic Quiz ({concept.quiz.length} questions)
            </div>
            {concept.quiz.map((q, idx) => (
              <details
                key={q.id}
                className="group rounded-[6px] border border-hairline bg-surface"
              >
                <summary className="flex cursor-pointer list-none items-start justify-between gap-2 px-3 py-2 text-xs font-medium text-ink">
                  <span className="min-w-0 break-words">
                    <span className="mr-1.5 font-mono tabular-nums text-ink-muted">
                      Q{idx + 1}.
                    </span>
                    {q.question}
                  </span>
                  <ChevronDown
                    className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ink-muted transition-transform group-open:rotate-180"
                    aria-hidden="true"
                  />
                </summary>
                <div className="space-y-1.5 border-t border-hairline px-3 py-2.5 text-xs leading-relaxed text-ink-secondary">
                  <p>
                    <strong className="text-ink">Expected Answer: </strong>
                    {q.expected_answer}
                  </p>
                  <p>
                    <strong className="text-ink">Explanation: </strong>
                    {q.explanation}
                  </p>
                  <p>
                    <strong className="text-warn">Common Misconception: </strong>
                    {q.common_misconception}
                  </p>
                </div>
              </details>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
