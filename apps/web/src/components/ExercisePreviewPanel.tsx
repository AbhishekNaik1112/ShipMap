"use client";

import Link from "next/link";
import { ArrowRight, BookText, Clock, Code2, Compass, Layers } from "lucide-react";
import { ConceptChips } from "./ConceptChips";
import { StageBadge, StartHereBadge } from "./StageBadge";
import type { Concept, Exercise, Project, Track } from "@/lib/types";

interface ExercisePreviewPanelProps {
  track: Track;
  project?: Project;
  exercises: Exercise[];
  selectedExerciseSlug: string;
  onSelectExercise: (slug: string) => void;
  conceptsById: Record<string, Concept>;
  isStartHere?: boolean;
}

export function ExercisePreviewPanel({
  track,
  project,
  exercises,
  selectedExerciseSlug,
  onSelectExercise,
  conceptsById,
  isStartHere = false,
}: ExercisePreviewPanelProps) {
  if (!project || exercises.length === 0) {
    return (
      <section
        aria-label="Track summary preview"
        className="min-w-0 rounded-[8px] border border-hairline bg-surface p-4 sm:p-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-hairline pb-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded-[4px] border border-hairline bg-subtle px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-ink-secondary">
                TRACK {track.number}
              </span>
              <span className="rounded-[4px] border border-hairline bg-canvas px-1.5 py-0.5 font-mono text-[11px] text-ink-muted">
                Planned — Track Metadata
              </span>
            </div>
            <h2 className="mt-1.5 text-base font-semibold text-ink">
              {track.title}
            </h2>
            <p className="mt-1 text-sm text-ink-secondary">{track.tagline}</p>
          </div>
          <Link
            href={`/docs/tracks/${track.id}`}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-[6px] border border-hairline bg-canvas px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:border-border-strong"
          >
            <BookText className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Read Track Spec</span>
          </Link>
        </div>

        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <div className="min-w-0">
            <h3 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
              Core Engineering Focus
            </h3>
            <ul className="mt-2 space-y-1.5 text-sm text-ink-secondary">
              {track.core_focus.map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <Compass
                    className="mt-1 h-3.5 w-3.5 shrink-0 text-accent"
                    aria-hidden="true"
                  />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="min-w-0">
            <h3 className="font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
              Planned Projects
            </h3>
            <div className="mt-2 space-y-2.5">
              {track.planned_projects.map((pp) => (
                <div
                  key={pp.title}
                  className="rounded-[6px] border border-hairline bg-canvas p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-medium text-ink">
                      {pp.title}
                    </span>
                    <span className="shrink-0 rounded-[4px] border border-hairline bg-subtle px-1.5 py-0.5 font-mono text-[10px] text-ink-muted">
                      {pp.runtime_tier}
                    </span>
                  </div>
                  <p className="mt-1 text-xs leading-relaxed text-ink-secondary">
                    {pp.summary}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
    );
  }

  const activeExercise =
    exercises.find((e) => e.slug === selectedExerciseSlug) ?? exercises[0]!;
  const conceptItems = activeExercise.concepts
    .map((cid) => conceptsById[cid])
    .filter((c): c is Concept => Boolean(c))
    .map((c) => ({ id: c.id, title: c.title }));

  return (
    <section
      aria-label="Live exercise preview"
      className="min-w-0 rounded-[8px] border border-hairline bg-surface p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-hairline pb-3.5">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-[4px] border border-hairline bg-subtle px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-ink-secondary">
              TRACK {track.number}
            </span>
            <StageBadge stage={project.stage} />
            {isStartHere && <StartHereBadge />}
            <span className="rounded-[4px] border border-accent/30 bg-accent-subtle px-1.5 py-0.5 font-mono text-[11px] font-medium tabular-nums text-accent">
              {project.estimated_hours}h · {project.difficulty}
            </span>
          </div>
          <h2 className="mt-1.5 text-base font-semibold text-ink sm:text-lg">
            {project.title}
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-ink-secondary sm:text-sm">
            {project.plain_english_summary || project.first_pass}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/studio/${project.id}/${activeExercise.slug}`}
            className="inline-flex items-center gap-1.5 rounded-[6px] bg-accent px-3 py-1.5 text-xs font-medium text-accent-ink transition-colors hover:bg-accent-hover"
          >
            <Code2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Open in Studio</span>
          </Link>
          <Link
            href={`/tracks/${project.track_id}/${project.id}`}
            className="inline-flex items-center gap-1.5 rounded-[6px] border border-hairline bg-canvas px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:border-border-strong"
          >
            <span>Open Project</span>
            <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          </Link>
          <Link
            href={`/docs/projects/${project.id}/${activeExercise.slug}`}
            className="inline-flex items-center gap-1.5 rounded-[6px] border border-hairline bg-canvas px-3 py-1.5 text-xs font-medium text-ink-secondary transition-colors hover:border-border-strong hover:text-ink"
          >
            <BookText className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Pure Docs</span>
          </Link>
        </div>
      </div>

      {/* Exercise switcher */}
      <div
        role="tablist"
        aria-label="Exercise sequence"
        className="mt-3 flex flex-wrap gap-1.5"
      >
        {exercises.map((ex) => {
          const isCurrent = ex.slug === activeExercise.slug;
          return (
            <button
              key={ex.id}
              type="button"
              role="tab"
              aria-selected={isCurrent}
              onClick={() => onSelectExercise(ex.slug)}
              className={`inline-flex max-w-full items-start gap-1.5 whitespace-normal break-words rounded-[6px] border px-2.5 py-1.5 text-left text-xs font-medium transition-colors ${
                isCurrent
                  ? "border-accent bg-accent-subtle text-accent"
                  : "border-hairline bg-canvas text-ink-secondary hover:border-border-strong hover:text-ink"
              }`}
            >
              <span className="shrink-0 font-mono tabular-nums">
                {String(ex.order).padStart(2, "0")}
              </span>
              <span>{ex.title}</span>
            </button>
          );
        })}
      </div>

      {/* Selected exercise detail */}
      <div className="mt-4 grid gap-4 lg:grid-cols-12">
        <div className="min-w-0 space-y-3 lg:col-span-7">
          <div className="flex flex-wrap items-center gap-3 font-mono text-xs tabular-nums text-ink-muted">
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
              <span>{activeExercise.estimated_minutes} min</span>
            </span>
            <span className="inline-flex items-center gap-1">
              <Layers className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{activeExercise.verification_spec.mode}</span>
            </span>
            <span className="max-w-full whitespace-normal break-all rounded-[4px] border border-hairline bg-subtle px-1.5 py-0.5 text-[11px] text-ink-secondary">
              {activeExercise.verification_spec.command}
            </span>
          </div>

          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-ink">
              {activeExercise.order}. {activeExercise.title}
            </h3>
            <p className="mt-1 break-words text-sm leading-relaxed text-ink-secondary">
              {activeExercise.prompt_summary}
            </p>
          </div>

          <div className="min-w-0">
            <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
              Concepts Practiced
            </div>
            <div className="mt-1.5">
              <ConceptChips items={conceptItems} maxVisible={2} />
            </div>
          </div>
        </div>

        <div className="min-w-0 rounded-[6px] border border-hairline bg-canvas p-3 lg:col-span-5">
          <div className="font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
            Try First (Mental Model)
          </div>
          <ul className="mt-2 space-y-2 text-xs leading-relaxed text-ink-secondary">
            {activeExercise.try_first.map((prompt) => (
              <li key={prompt} className="border-l-2 border-accent pl-2.5">
                {prompt}
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
