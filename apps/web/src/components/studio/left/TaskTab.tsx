"use client";

import { CheckSquare, Clock, Compass, ShieldAlert, Terminal } from "lucide-react";
import type { Exercise } from "@/lib/types";

interface TaskTabProps {
  exercise: Exercise;
}

export function TaskTab({ exercise }: TaskTabProps) {
  return (
    <div className="space-y-5">
      {/* Exercise Metadata */}
      <div className="flex flex-wrap items-center gap-2 border-b border-hairline pb-3 font-mono text-[11px]">
        <span className="rounded-[4px] border border-hairline bg-subtle px-2 py-0.5 font-semibold tabular-nums text-ink-secondary">
          EX {String(exercise.order).padStart(2, "0")}
        </span>
        <span className="inline-flex items-center gap-1 rounded-[4px] border border-hairline bg-canvas px-2 py-0.5 tabular-nums text-ink-secondary">
          <Clock className="h-3 w-3 shrink-0 text-accent" aria-hidden="true" />
          <span>{exercise.estimated_minutes} min</span>
        </span>
        <span className="rounded-[4px] border border-hairline bg-canvas px-2 py-0.5 text-ink-muted">
          tier: {exercise.runtime_tier}
        </span>
      </div>

      {/* Rendered Task Prompt */}
      <div
        className="docs-prose min-w-0 break-words"
        dangerouslySetInnerHTML={{ __html: exercise.prompt_html }}
      />

      {/* Try First */}
      {exercise.try_first.length > 0 ? (
        <section
          aria-label="Try First"
          className="rounded-[6px] border border-hairline bg-canvas p-3.5"
        >
          <div className="flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
            <Compass className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
            <span>Try First (Mental Model)</span>
          </div>
          <ul className="mt-2.5 space-y-2 text-xs leading-relaxed text-ink-secondary">
            {exercise.try_first.map((item) => (
              <li key={item} className="border-l-2 border-accent pl-2.5">
                {item}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {/* Explicit Scope Guardrails */}
      {exercise.scope_guardrails.length > 0 ? (
        <section
          aria-label="Explicit Scope Guardrails"
          className="rounded-[6px] border border-hairline bg-canvas p-3.5"
        >
          <div className="flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
            <ShieldAlert className="h-3.5 w-3.5 shrink-0 text-warn" aria-hidden="true" />
            <span>Explicit Scope Guardrails</span>
          </div>
          <ul className="mt-2.5 space-y-1.5 text-xs leading-relaxed text-ink-secondary">
            {exercise.scope_guardrails.map((item) => (
              <li key={item} className="flex items-start gap-2">
                <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-border-strong" aria-hidden="true" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      {/* Verification Spec */}
      <section
        aria-label="Verification Spec"
        className="rounded-[6px] border border-hairline bg-canvas p-3.5"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
            <Terminal className="h-3.5 w-3.5 shrink-0 text-accent" aria-hidden="true" />
            <span>Verification Spec</span>
          </div>
          <span className="rounded-[4px] border border-hairline bg-subtle px-1.5 py-0.5 font-mono text-[10px] text-ink-secondary">
            {exercise.verification_spec.mode}
          </span>
        </div>

        <div className="mt-2.5 overflow-x-auto rounded-[4px] border border-hairline bg-subtle px-2.5 py-1.5 font-mono text-xs text-ink">
          <code>{exercise.verification_spec.command}</code>
        </div>

        {exercise.verification_spec.rubric.length > 0 ? (
          <ul className="mt-3 space-y-1.5 text-xs leading-relaxed text-ink-secondary">
            {exercise.verification_spec.rubric.map((criterion) => (
              <li key={criterion} className="flex items-start gap-2">
                <CheckSquare
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-accent"
                  aria-hidden="true"
                />
                <span>{criterion}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </section>
    </div>
  );
}
