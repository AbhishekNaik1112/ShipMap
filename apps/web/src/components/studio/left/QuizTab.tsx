"use client";

import { useMemo } from "react";
import {
  AlertTriangle,
  BookmarkCheck,
  CheckCircle2,
  Eye,
  EyeOff,
  RotateCcw,
  XCircle,
} from "lucide-react";
import {
  saveQuizProgress,
  studioDb,
  useLiveQuery,
  type QuizProgressRecord,
} from "@/lib/studio-db";
import type { Concept } from "@/lib/types";

interface QuizTabProps {
  concepts: Concept[];
}

type SelfGrade = QuizProgressRecord["selfGrade"];

export function QuizTab({ concepts }: QuizTabProps) {
  const conceptIds = useMemo(() => concepts.map((c) => c.id), [concepts]);
  const conceptIdsKey = conceptIds.join(",");

  const progressRows = useLiveQuery(
    async () => {
      if (conceptIds.length === 0) return [] as QuizProgressRecord[];
      return studioDb.quizProgress.where("conceptId").anyOf(conceptIds).toArray();
    },
    [conceptIdsKey],
    [] as QuizProgressRecord[]
  );

  const progressById = useMemo(() => {
    const map: Record<string, QuizProgressRecord> = {};
    for (const row of progressRows) {
      map[row.id] = row;
    }
    return map;
  }, [progressRows]);

  const tally = useMemo(() => {
    let total = 0;
    let revealed = 0;
    let knewIt = 0;
    let missed = 0;
    let review = 0;

    for (const concept of concepts) {
      for (const q of concept.quiz) {
        total += 1;
        const row = progressById[`${concept.id}:${q.id}`];
        if (row?.revealed) revealed += 1;
        if (row?.selfGrade === "knew_it") knewIt += 1;
        else if (row?.selfGrade === "missed") missed += 1;
        else if (row?.selfGrade === "review") review += 1;
      }
    }

    return { total, revealed, knewIt, missed, review };
  }, [concepts, progressById]);

  if (concepts.length === 0 || tally.total === 0) {
    return (
      <div className="rounded-[6px] border border-hairline bg-canvas p-4 text-xs text-ink-muted">
        No diagnostic quiz questions are attached to this exercise.
      </div>
    );
  }

  async function handleToggleReveal(conceptId: string, questionId: string) {
    const id = `${conceptId}:${questionId}`;
    const existing = progressById[id];
    await saveQuizProgress({
      id,
      conceptId,
      questionId,
      revealed: !(existing?.revealed ?? false),
      selfGrade: existing?.selfGrade ?? "unanswered",
    });
  }

  async function handleSetGrade(
    conceptId: string,
    questionId: string,
    grade: Exclude<SelfGrade, "unanswered">
  ) {
    const id = `${conceptId}:${questionId}`;
    const existing = progressById[id];
    const nextGrade: SelfGrade =
      existing?.selfGrade === grade ? "unanswered" : grade;
    await saveQuizProgress({
      id,
      conceptId,
      questionId,
      revealed: existing?.revealed ?? true,
      selfGrade: nextGrade,
    });
  }

  async function handleResetAll() {
    for (const concept of concepts) {
      for (const q of concept.quiz) {
        const id = `${concept.id}:${q.id}`;
        if (progressById[id]) {
          await saveQuizProgress({
            id,
            conceptId: concept.id,
            questionId: q.id,
            revealed: false,
            selfGrade: "unanswered",
          });
        }
      }
    }
  }

  return (
    <div className="space-y-4">
      {/* Tally Header */}
      <div className="rounded-[8px] border border-hairline bg-canvas p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono text-[11px] font-semibold uppercase tracking-wider text-ink-muted">
            Self-Check Tally
          </span>
          <button
            type="button"
            onClick={() => void handleResetAll()}
            className="inline-flex items-center gap-1 rounded-[4px] border border-hairline bg-surface px-2 py-0.5 font-mono text-[10px] text-ink-secondary hover:border-border-strong hover:text-ink"
          >
            <RotateCcw className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span>Reset</span>
          </button>
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-2 font-mono text-[11px] tabular-nums">
          <span className="rounded-[4px] border border-hairline bg-surface px-2 py-0.5 text-ink-secondary">
            Total: {tally.total}
          </span>
          <span className="rounded-[4px] border border-hairline bg-surface px-2 py-0.5 text-ink-secondary">
            Revealed: {tally.revealed}/{tally.total}
          </span>
          <span className="inline-flex items-center gap-1 rounded-[4px] border border-pass/40 bg-surface px-2 py-0.5 text-pass">
            <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span>Got it: {tally.knewIt}</span>
          </span>
          <span className="inline-flex items-center gap-1 rounded-[4px] border border-fail/40 bg-surface px-2 py-0.5 text-fail">
            <XCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span>Missed: {tally.missed}</span>
          </span>
          <span className="inline-flex items-center gap-1 rounded-[4px] border border-warn/40 bg-surface px-2 py-0.5 text-warn">
            <BookmarkCheck className="h-3 w-3 shrink-0" aria-hidden="true" />
            <span>Review: {tally.review}</span>
          </span>
        </div>
      </div>

      {/* Per-Concept Questions */}
      {concepts.map((concept) => (
        <section
          key={concept.id}
          aria-label={`Quiz for ${concept.title}`}
          className="space-y-2.5 rounded-[8px] border border-hairline bg-canvas p-3.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-2">
            <h3 className="text-xs font-semibold text-ink">{concept.title}</h3>
            <span className="font-mono text-[10px] tabular-nums text-ink-muted">
              {concept.quiz.length} questions
            </span>
          </div>

          <div className="space-y-3">
            {concept.quiz.map((q, idx) => {
              const row = progressById[`${concept.id}:${q.id}`];
              const isRevealed = row?.revealed ?? false;
              const grade: SelfGrade = row?.selfGrade ?? "unanswered";

              return (
                <article
                  key={q.id}
                  className="rounded-[6px] border border-hairline bg-surface p-3 text-xs"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <p className="min-w-0 flex-1 break-words font-medium leading-relaxed text-ink">
                      <span className="mr-1.5 font-mono tabular-nums text-ink-muted">
                        Q{idx + 1}.
                      </span>
                      {q.question}
                    </p>
                  </div>

                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="button"
                      aria-expanded={isRevealed}
                      onClick={() => void handleToggleReveal(concept.id, q.id)}
                      className="inline-flex items-center gap-1.5 rounded-[6px] border border-hairline bg-canvas px-2.5 py-1 text-[11px] font-medium text-ink-secondary transition-colors hover:border-border-strong hover:text-ink"
                    >
                      {isRevealed ? (
                        <EyeOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      ) : (
                        <Eye className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      )}
                      <span>{isRevealed ? "Hide Answer" : "Reveal Answer"}</span>
                    </button>

                    <div
                      role="group"
                      aria-label={`Self-grade for question ${idx + 1}`}
                      className="flex flex-wrap items-center gap-1.5"
                    >
                      <button
                        type="button"
                        aria-pressed={grade === "knew_it"}
                        onClick={() =>
                          void handleSetGrade(concept.id, q.id, "knew_it")
                        }
                        className={`inline-flex items-center gap-1 rounded-[4px] border px-2 py-1 text-[11px] font-medium transition-colors ${
                          grade === "knew_it"
                            ? "border-pass bg-accent-subtle text-pass"
                            : "border-hairline bg-canvas text-ink-secondary hover:border-border-strong hover:text-ink"
                        }`}
                      >
                        <CheckCircle2
                          className="h-3 w-3 shrink-0"
                          aria-hidden="true"
                        />
                        <span>Got it</span>
                      </button>

                      <button
                        type="button"
                        aria-pressed={grade === "missed"}
                        onClick={() =>
                          void handleSetGrade(concept.id, q.id, "missed")
                        }
                        className={`inline-flex items-center gap-1 rounded-[4px] border px-2 py-1 text-[11px] font-medium transition-colors ${
                          grade === "missed"
                            ? "border-fail bg-subtle text-fail"
                            : "border-hairline bg-canvas text-ink-secondary hover:border-border-strong hover:text-ink"
                        }`}
                      >
                        <XCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
                        <span>Missed</span>
                      </button>

                      <button
                        type="button"
                        aria-pressed={grade === "review"}
                        onClick={() =>
                          void handleSetGrade(concept.id, q.id, "review")
                        }
                        className={`inline-flex items-center gap-1 rounded-[4px] border px-2 py-1 text-[11px] font-medium transition-colors ${
                          grade === "review"
                            ? "border-warn bg-subtle text-warn"
                            : "border-hairline bg-canvas text-ink-secondary hover:border-border-strong hover:text-ink"
                        }`}
                      >
                        <BookmarkCheck
                          className="h-3 w-3 shrink-0"
                          aria-hidden="true"
                        />
                        <span>Review</span>
                      </button>
                    </div>
                  </div>

                  {isRevealed ? (
                    <div className="mt-3 space-y-2 border-t border-hairline pt-2.5 text-xs leading-relaxed text-ink-secondary">
                      <p>
                        <strong className="text-ink">Expected Answer: </strong>
                        {q.expected_answer}
                      </p>
                      <p>
                        <strong className="text-ink">Explanation: </strong>
                        {q.explanation}
                      </p>
                      <p className="flex items-start gap-1.5 rounded-[4px] border border-warn/30 bg-canvas p-2">
                        <AlertTriangle
                          className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warn"
                          aria-hidden="true"
                        />
                        <span>
                          <strong className="text-warn">
                            Common Misconception:{" "}
                          </strong>
                          {q.common_misconception}
                        </span>
                      </p>
                    </div>
                  ) : null}
                </article>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
