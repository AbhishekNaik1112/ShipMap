"use client";

import Link from "next/link";
import { ArrowRight, BookOpen, Lightbulb } from "lucide-react";
import { StageBadge } from "@/components/StageBadge";
import type { Concept, Exercise, Project } from "@/lib/types";

interface PlainEnglishTabProps {
  project: Project;
  exercise: Exercise;
  concepts: Concept[];
  onSwitchToTask?: () => void;
}

export function PlainEnglishTab({
  project,
  exercise,
  concepts,
  onSwitchToTask,
}: PlainEnglishTabProps) {
  return (
    <div className="space-y-5">
      {/* Exercise Plain-English Overview */}
      <section
        aria-label="In Plain English summary"
        className="rounded-[6px] border border-hairline bg-canvas p-3.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Lightbulb className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
            <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-accent">
              In Plain English
            </span>
          </div>
          <StageBadge stage={exercise.stage} compact />
        </div>
        <p className="mt-2 text-xs leading-relaxed text-ink-secondary">
          {project.plain_english_summary}
        </p>
      </section>

      {/* Exercise Step-by-Step Layman Walkthrough */}
      <section aria-label="Step-by-step plain-English walkthrough">
        <div className="mb-2.5 flex items-center justify-between gap-2">
          <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
            Step-by-Step Intuition
          </h2>
          <span className="font-mono text-[10px] tabular-nums text-ink-muted">
            {exercise.layman_steps.length} steps
          </span>
        </div>

        {exercise.layman_steps.length === 0 ? (
          <p className="rounded-[6px] border border-hairline bg-canvas p-3 text-xs text-ink-secondary">
            Step-by-step layman notes are not available for this exercise yet.
          </p>
        ) : (
          <ol className="space-y-2.5">
            {exercise.layman_steps.map((step, index) => (
              <li
                key={`${step.title}-${index}`}
                className="rounded-[6px] border border-hairline bg-canvas p-3"
              >
                <div className="flex items-start gap-2">
                  <span className="mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-[4px] border border-hairline bg-surface font-mono text-[11px] font-semibold tabular-nums text-accent">
                    {index + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <h3 className="text-xs font-semibold text-ink">
                      {step.title}
                    </h3>
                    <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                      {step.explanation}
                    </p>
                    {step.analogy ? (
                      <p className="mt-2 rounded-[4px] border border-hairline bg-surface px-2.5 py-1.5 text-xs leading-relaxed text-ink-secondary">
                        <span className="font-mono text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                          Everyday analogy:{" "}
                        </span>
                        {step.analogy}
                      </p>
                    ) : null}
                  </div>
                </div>
              </li>
            ))}
          </ol>
        )}
      </section>

      {/* Linked Concepts in Plain English */}
      {concepts.length > 0 ? (
        <section aria-label="Concepts in plain English" className="space-y-3">
          <h2 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
            Core Ideas Behind This Step
          </h2>
          {concepts.map((concept) => (
            <article
              key={concept.id}
              className="rounded-[6px] border border-hairline bg-canvas p-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-semibold text-ink">
                  {concept.title}
                </h3>
                <Link
                  href={`/docs/concepts/${concept.id}`}
                  className="inline-flex items-center gap-1 font-mono text-[10px] text-accent hover:underline"
                >
                  <BookOpen className="h-3 w-3" aria-hidden="true" />
                  <span>Docs</span>
                </Link>
              </div>
              {concept.layman_steps.length > 0 ? (
                <ol className="mt-2 space-y-2">
                  {concept.layman_steps.map((step, sIdx) => (
                    <li
                      key={`${concept.id}-${step.title}-${sIdx}`}
                      className="rounded-[4px] border border-hairline bg-surface p-2.5"
                    >
                      <div className="text-xs font-medium text-ink">
                        <span className="mr-1.5 font-mono text-[11px] tabular-nums text-accent">
                          {sIdx + 1}.
                        </span>
                        {step.title}
                      </div>
                      <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                        {step.explanation}
                      </p>
                      {step.analogy ? (
                        <p className="mt-1.5 rounded-[4px] border border-hairline bg-canvas px-2 py-1 text-[11px] leading-relaxed text-ink-muted">
                          <strong className="text-ink-secondary">
                            Analogy:
                          </strong>{" "}
                          {step.analogy}
                        </p>
                      ) : null}
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="mt-1.5 text-xs leading-relaxed text-ink-secondary">
                  {concept.definition}
                </p>
              )}
            </article>
          ))}
        </section>
      ) : null}

      {onSwitchToTask ? (
        <div className="border-t border-hairline pt-3">
          <button
            type="button"
            onClick={onSwitchToTask}
            className="inline-flex items-center gap-1.5 rounded-[6px] bg-accent px-3 py-1.5 text-xs font-medium text-accent-ink hover:bg-accent-hover"
          >
            <span>Ready to Code — Open Task Spec</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      ) : null}
    </div>
  );
}
