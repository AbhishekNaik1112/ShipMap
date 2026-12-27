"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  BookOpen,
  CheckCircle2,
  Cloud,
  ExternalLink,
  Eye,
  EyeOff,
  HardDrive,
  Keyboard,
  Layers,
  RotateCcw,
} from "lucide-react";
import {
  AUTH_CHANGE_EVENT,
  apiFsrsCardToLocal,
  getReviewQueueRemote,
  hasSessionHint,
  isApiConfigured,
  postReviewRatingRemote,
  syncFsrsCardsRemote,
} from "@/lib/api-client";
import {
  createNewFsrsCard,
  previewFsrsRatings,
  type FsrsRating,
} from "@/lib/fsrs";
import {
  recordFsrsReview,
  studioDb,
  upsertSyncedFsrsCards,
  useLiveQuery,
  type FsrsCardRecord,
} from "@/lib/studio-db";
import type { ConceptSourceRef, SourceEntry } from "@/lib/types";

export interface ReviewQuizCardItem {
  quizItemId: string; // canonical "<concept_id>:<quiz_id>"
  conceptId: string;
  conceptTitle: string;
  conceptTags: string[];
  conceptSources: ConceptSourceRef[];
  quizId: string;
  quizOrder: number;
  question: string;
  expectedAnswer: string;
  explanation: string;
  commonMisconception: string;
}

export interface ReviewConceptOption {
  id: string;
  title: string;
}

interface DailyReviewWorkbenchProps {
  cards: ReviewQuizCardItem[];
  concepts: ReviewConceptOption[];
  sourcesById: Record<string, SourceEntry>;
}

const RATINGS: FsrsRating[] = [1, 2, 3, 4];

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  const tagName = target.tagName;
  if (tagName === "INPUT" || tagName === "TEXTAREA" || tagName === "SELECT") {
    return true;
  }
  return Boolean(target.closest('[contenteditable="true"], [contenteditable=""]'));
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

export function DailyReviewWorkbench({
  cards,
  concepts,
  sourcesById,
}: DailyReviewWorkbenchProps) {
  const apiConfigured = isApiConfigured();
  const [selectedConceptId, setSelectedConceptId] = useState<string>("all");
  const [revealed, setRevealed] = useState(false);
  const [reviewAhead, setReviewAhead] = useState(false);
  const [sessionReviewedCount, setSessionReviewedCount] = useState(0);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [hasSession, setHasSession] = useState<boolean>(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSubmittingRef = useRef(false);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);

  const storedCards = useLiveQuery(
    async () => studioDb.fsrsCards.toArray(),
    [],
    [] as FsrsCardRecord[]
  );

  // Track session state & pull all remote FSRS cards (including non-due) lazily
  // only when session hint exists
  useEffect(() => {
    const updateSession = () => {
      const active = apiConfigured && hasSessionHint();
      setHasSession(active);
      if (active) {
        void syncFsrsCardsRemote([])
          .then((syncRes) => {
            if (syncRes.cards.length > 0) {
              return upsertSyncedFsrsCards(syncRes.cards.map(apiFsrsCardToLocal));
            }
            return getReviewQueueRemote(Math.min(Math.max(cards.length, 1), 200)).then((queue) => {
              const remoteCards = queue.items
                .map((item) => item.card)
                .filter((c): c is NonNullable<typeof c> => c !== null)
                .map(apiFsrsCardToLocal);
              if (remoteCards.length > 0) {
                return upsertSyncedFsrsCards(remoteCards);
              }
              return undefined;
            });
          })
          .catch(() => {
            // Keep offline Dexie queue functional if server unreachable
          });
      }
    };

    updateSession();
    window.addEventListener(AUTH_CHANGE_EVENT, updateSession);
    return () => window.removeEventListener(AUTH_CHANGE_EVENT, updateSession);
  }, [apiConfigured, cards.length]);

  const storedById = useMemo(() => {
    const map = new Map<string, FsrsCardRecord>();
    for (const row of storedCards) {
      map.set(row.quizItemId, row);
    }
    return map;
  }, [storedCards]);

  const scopedCards = useMemo(() => {
    if (selectedConceptId === "all") return cards;
    return cards.filter((c) => c.conceptId === selectedConceptId);
  }, [cards, selectedConceptId]);

  const queueStats = useMemo(() => {
    const dueItems: Array<{ item: ReviewQuizCardItem; record: FsrsCardRecord }> =
      [];
    const newItems: Array<{ item: ReviewQuizCardItem; record: FsrsCardRecord }> =
      [];
    const upcomingItems: Array<{
      item: ReviewQuizCardItem;
      record: FsrsCardRecord;
    }> = [];
    let reviewedTotal = 0;

    for (const item of scopedCards) {
      const existing = storedById.get(item.quizItemId);
      if (!existing || existing.state === "new") {
        newItems.push({
          item,
          record:
            existing ?? createNewFsrsCard(item.quizItemId, item.conceptId, nowMs),
        });
        continue;
      }

      reviewedTotal += 1;
      if (existing.dueAt <= nowMs) {
        dueItems.push({ item, record: existing });
      } else {
        upcomingItems.push({ item, record: existing });
      }
    }

    dueItems.sort((a, b) => a.record.dueAt - b.record.dueAt);
    upcomingItems.sort((a, b) => a.record.dueAt - b.record.dueAt);

    const activeQueue = [...dueItems, ...newItems];
    if (activeQueue.length === 0 && reviewAhead) {
      activeQueue.push(...upcomingItems);
    }

    return {
      totalCount: scopedCards.length,
      dueCount: dueItems.length,
      newCount: newItems.length,
      reviewedCount: reviewedTotal,
      upcomingCount: upcomingItems.length,
      earliestUpcomingDueAt: upcomingItems[0]?.record.dueAt ?? null,
      queue: activeQueue,
    };
  }, [scopedCards, storedById, nowMs, reviewAhead]);

  const activeEntry = queueStats.queue[0] ?? null;

  // Idle re-due timer: when queue is empty and upcoming cards exist, wake up
  // when the earliest upcoming card becomes due (clamped 1s..60s).
  useEffect(() => {
    if (activeEntry !== null || queueStats.earliestUpcomingDueAt === null) {
      return;
    }
    const delayMs = Math.max(
      1000,
      Math.min(queueStats.earliestUpcomingDueAt - Date.now(), 60_000)
    );
    const timer = window.setTimeout(() => {
      setNowMs(Date.now());
    }, delayMs);
    return () => window.clearTimeout(timer);
  }, [activeEntry, queueStats.earliestUpcomingDueAt, nowMs]);

  const ratingPreviews = useMemo(() => {
    if (!activeEntry) return null;
    return previewFsrsRatings(activeEntry.record, nowMs);
  }, [activeEntry, nowMs]);

  // Reset reveal when active card changes
  useEffect(() => {
    setRevealed(false);
  }, [activeEntry?.item.quizItemId]);

  const handleRate = useCallback(
    async (rating: FsrsRating) => {
      if (!activeEntry || isSubmittingRef.current) return;
      isSubmittingRef.current = true;
      setIsSubmitting(true);
      setSyncNotice(null);
      const reviewTime = Date.now();
      try {
        await recordFsrsReview(
          activeEntry.item.quizItemId,
          activeEntry.item.conceptId,
          rating,
          reviewTime
        );
        setSessionReviewedCount((prev) => prev + 1);
        setNowMs(reviewTime);
        setRevealed(false);

        if (apiConfigured && hasSessionHint()) {
          void postReviewRatingRemote(activeEntry.item.quizItemId, rating)
            .then((res) =>
              upsertSyncedFsrsCards([apiFsrsCardToLocal(res.card)])
            )
            .catch(() => {
              setSyncNotice(
                "Saved locally. Cloud sync will retry when you sync your account."
              );
            });
        }
      } finally {
        isSubmittingRef.current = false;
        setIsSubmitting(false);
      }
    },
    [activeEntry, apiConfigured]
  );

  // Keyboard shortcuts: Space to reveal, 1-4 to rate (IME & input safe)
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.isComposing) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (isEditableElement(event.target)) return;
      if (document.querySelector('[role="dialog"][data-state="open"]')) return;
      if (!activeEntry) return;

      if (event.code === "Space" || event.key === " ") {
        event.preventDefault();
        setRevealed((prev) => !prev);
        return;
      }

      if (
        event.key === "1" ||
        event.key === "2" ||
        event.key === "3" ||
        event.key === "4"
      ) {
        event.preventDefault();
        const rating = Number(event.key) as FsrsRating;
        void handleRate(rating);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [activeEntry, handleRate]);

  return (
    <main
      data-testid="daily-review-workbench"
      className="mx-auto w-full max-w-4xl space-y-5 px-4 py-6 sm:px-6"
    >
      {/* Top Header */}
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-hairline pb-4">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="flex items-center gap-2 text-lg font-semibold tracking-tight text-ink sm:text-xl">
              <Layers className="h-4 w-4 shrink-0 text-accent" aria-hidden="true" />
              <span>Daily Review (FSRS-4.5)</span>
            </h1>
            <span
              data-testid="review-sync-mode-badge"
              className={`inline-flex items-center gap-1 rounded-[4px] border px-2 py-0.5 font-mono text-[11px] ${
                hasSession
                  ? "border-pass/40 bg-surface text-pass"
                  : "border-hairline bg-surface text-ink-secondary"
              }`}
            >
              {hasSession ? (
                <Cloud className="h-3 w-3 shrink-0" aria-hidden="true" />
              ) : (
                <HardDrive className="h-3 w-3 shrink-0" aria-hidden="true" />
              )}
              <span>{hasSession ? "Synced" : "Guest Offline Mode"}</span>
            </span>
          </div>
          <p className="text-xs leading-relaxed text-ink-secondary">
            Spaced-repetition recall across all{" "}
            <span className="font-mono tabular-nums text-ink">
              {cards.length}
            </span>{" "}
            diagnostic concept cards grounded in vetted human sources.
          </p>
        </div>

        <div className="flex w-full min-w-0 max-w-full flex-wrap items-center gap-2 sm:w-auto">
          <label htmlFor="review-concept-filter" className="sr-only">
            Filter by concept
          </label>
          <select
            id="review-concept-filter"
            data-testid="review-concept-filter"
            aria-label="Filter by concept"
            value={selectedConceptId}
            onChange={(e) => {
              setSelectedConceptId(e.target.value);
              setReviewAhead(false);
              setNowMs(Date.now());
            }}
            className="h-8 w-full min-w-0 max-w-full rounded-[6px] border border-hairline bg-surface px-2.5 text-xs text-ink focus:border-accent focus:outline-none sm:w-auto"
          >
            <option value="all">
              All Concepts ({cards.length} cards)
            </option>
            {concepts.map((concept) => (
              <option key={concept.id} value={concept.id}>
                {concept.title}
              </option>
            ))}
          </select>
        </div>
      </header>

      {/* Queue Summary Strip */}
      <section
        aria-label="Review queue summary"
        data-testid="review-queue-summary"
        className="grid grid-cols-2 gap-2.5 sm:grid-cols-4"
      >
        <div className="rounded-[8px] border border-hairline bg-surface px-3 py-2.5">
          <div className="font-mono text-[11px] uppercase tracking-wider text-ink-muted">
            Due Now
          </div>
          <div
            data-testid="review-due-count"
            className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-accent"
          >
            {queueStats.dueCount}
          </div>
        </div>
        <div className="rounded-[8px] border border-hairline bg-surface px-3 py-2.5">
          <div className="font-mono text-[11px] uppercase tracking-wider text-ink-muted">
            New
          </div>
          <div
            data-testid="review-new-count"
            className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-ink"
          >
            {queueStats.newCount}
          </div>
        </div>
        <div className="rounded-[8px] border border-hairline bg-surface px-3 py-2.5">
          <div className="font-mono text-[11px] uppercase tracking-wider text-ink-muted">
            Reviewed
          </div>
          <div
            data-testid="review-reviewed-count"
            className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-pass"
          >
            {queueStats.reviewedCount}
          </div>
        </div>
        <div className="rounded-[8px] border border-hairline bg-surface px-3 py-2.5">
          <div className="font-mono text-[11px] uppercase tracking-wider text-ink-muted">
            Total
          </div>
          <div
            data-testid="review-total-count"
            className="mt-0.5 font-mono text-lg font-semibold tabular-nums text-ink"
          >
            {queueStats.totalCount}
          </div>
        </div>
      </section>

      {syncNotice ? (
        <div
          role="status"
          className="rounded-[6px] border border-warn/40 bg-surface px-3 py-2 text-xs text-warn"
        >
          {syncNotice}
        </div>
      ) : null}

      {/* Active Review Card or Empty Queue */}
      {activeEntry && ratingPreviews ? (
        <article
          data-testid="review-card"
          data-quiz-item-id={activeEntry.item.quizItemId}
          aria-label={`Review card for ${activeEntry.item.conceptTitle}`}
          className="space-y-4 rounded-[8px] border border-hairline bg-surface p-4 sm:p-5"
        >
          {/* Concept Meta Header */}
          <div className="flex flex-wrap items-start justify-between gap-2 border-b border-hairline pb-3">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  href={`/docs/concepts/${activeEntry.item.conceptId}`}
                  className="text-xs font-semibold text-accent hover:underline"
                >
                  {activeEntry.item.conceptTitle}
                </Link>
                <span className="rounded-[4px] border border-hairline bg-canvas px-1.5 py-0.5 font-mono text-[10px] uppercase text-ink-muted">
                  {activeEntry.record.state}
                </span>
                <span className="font-mono text-[10px] tabular-nums text-ink-muted">
                  Card Q{activeEntry.item.quizOrder} · Reps{" "}
                  {activeEntry.record.reps}
                </span>
              </div>

              {activeEntry.item.conceptTags.length > 0 ? (
                <div className="flex flex-wrap gap-1">
                  {activeEntry.item.conceptTags.slice(0, 5).map((tag) => (
                    <span
                      key={tag}
                      className="rounded-[4px] border border-hairline bg-subtle px-1.5 py-0.5 font-mono text-[10px] text-ink-muted"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              ) : null}
            </div>

            <div className="inline-flex items-center gap-1.5 rounded-[4px] border border-hairline bg-canvas px-2 py-1 font-mono text-[10px] text-ink-muted">
              <Keyboard className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span>Space: Reveal · 1-4: Rate</span>
            </div>
          </div>

          {/* Prompt Question */}
          <div className="space-y-3">
            <p
              data-testid="review-question"
              className="text-base font-medium leading-relaxed text-ink"
            >
              {activeEntry.item.question}
            </p>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                data-testid="review-reveal-btn"
                aria-expanded={revealed}
                onClick={() => setRevealed((prev) => !prev)}
                className="inline-flex items-center gap-1.5 rounded-[6px] border border-hairline bg-canvas px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:border-border-strong hover:bg-subtle"
              >
                {revealed ? (
                  <EyeOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                ) : (
                  <Eye className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                )}
                <span>{revealed ? "Hide Answer" : "Reveal Answer"}</span>
                <kbd className="rounded-[4px] border border-hairline bg-surface px-1 py-0 font-mono text-[10px] text-ink-muted">
                  Space
                </kbd>
              </button>
            </div>
          </div>

          {/* Revealed Answer Panel */}
          {revealed ? (
            <div
              data-testid="review-answer-panel"
              className="space-y-3 rounded-[6px] border border-hairline bg-canvas p-3.5 text-xs leading-relaxed"
            >
              <div>
                <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                  Expected Answer
                </div>
                <p className="mt-1 text-sm text-ink">
                  {activeEntry.item.expectedAnswer}
                </p>
              </div>

              <div className="border-t border-hairline pt-2.5">
                <div className="font-mono text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                  Explanation
                </div>
                <p className="mt-1 text-ink-secondary">
                  {activeEntry.item.explanation}
                </p>
              </div>

              <div className="flex items-start gap-2 rounded-[4px] border border-warn/40 bg-surface p-2.5">
                <AlertTriangle
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warn"
                  aria-hidden="true"
                />
                <div className="text-ink-secondary">
                  <strong className="text-warn">Common Misconception: </strong>
                  {activeEntry.item.commonMisconception}
                </div>
              </div>
            </div>
          ) : null}

          {/* Rating Buttons */}
          <div className="border-t border-hairline pt-3">
            <div className="mb-2 font-mono text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
              Rate Recall (Schedules Next Review)
            </div>
            <div
              role="group"
              aria-label="FSRS recall rating"
              className="grid grid-cols-2 gap-2 sm:grid-cols-4"
            >
              {RATINGS.map((rating) => {
                const preview = ratingPreviews[rating];
                const toneClass =
                  rating === 1
                    ? "border-fail/40 hover:border-fail text-fail"
                    : rating === 2
                      ? "border-warn/40 hover:border-warn text-warn"
                      : rating === 3
                        ? "border-accent/50 hover:border-accent text-accent"
                        : "border-pass/40 hover:border-pass text-pass";
                return (
                  <button
                    key={rating}
                    type="button"
                    data-testid={`review-rate-${rating}`}
                    disabled={isSubmitting}
                    onClick={() => void handleRate(rating)}
                    className={`flex flex-col items-start gap-0.5 rounded-[6px] border bg-canvas px-3 py-2 text-left transition-colors hover:bg-subtle disabled:opacity-60 ${toneClass}`}
                  >
                    <div className="flex w-full items-center justify-between gap-1">
                      <span className="text-xs font-semibold">
                        {preview.label}
                      </span>
                      <kbd className="rounded-[4px] border border-hairline bg-surface px-1 py-0 font-mono text-[10px] tabular-nums text-ink-muted">
                        {rating}
                      </kbd>
                    </div>
                    <span className="font-mono text-[11px] tabular-nums text-ink-secondary">
                      {preview.intervalLabel}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Vetted Human Source Citations */}
          {activeEntry.item.conceptSources.length > 0 ? (
            <div className="border-t border-hairline pt-3">
              <div className="mb-2 flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                <BookOpen className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>
                  Vetted Human Sources ({activeEntry.item.conceptSources.length})
                </span>
              </div>
              <ul className="space-y-1.5">
                {activeEntry.item.conceptSources.map((ref) => {
                  const src = sourcesById[ref.source_id];
                  const candidateUrl = ref.url ?? src?.url;
                  const safeUrl = isSafeExternalUrl(candidateUrl)
                    ? candidateUrl
                    : null;
                  return (
                    <li
                      key={`${ref.source_id}-${ref.section}`}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-[6px] border border-hairline bg-canvas px-2.5 py-1.5 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="font-medium text-ink">
                          {src?.title ?? ref.source_id}
                        </span>
                        <span className="text-ink-secondary">
                          {" "}
                          — {ref.section}
                        </span>
                      </div>
                      {safeUrl ? (
                        <a
                          href={safeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex shrink-0 items-center gap-1 font-mono text-[11px] text-accent hover:underline"
                        >
                          <span>Source</span>
                          <ExternalLink
                            className="h-3 w-3 shrink-0"
                            aria-hidden="true"
                          />
                        </a>
                      ) : null}
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}
        </article>
      ) : (
        <section
          data-testid="review-empty-state"
          aria-label="Review queue complete"
          className="rounded-[8px] border border-hairline bg-surface p-6 text-center"
        >
          <CheckCircle2
            className="mx-auto h-6 w-6 text-pass"
            aria-hidden="true"
          />
          <h2 className="mt-2 text-sm font-semibold text-ink">
            Queue caught up
          </h2>
          <p className="mt-1 text-xs text-ink-secondary">
            {queueStats.upcomingCount > 0
              ? `No cards are due right now (${queueStats.upcomingCount} scheduled for later).`
              : "All cards in this filter have been reviewed."}
            {sessionReviewedCount > 0
              ? ` Reviewed ${sessionReviewedCount} card${sessionReviewedCount === 1 ? "" : "s"} this session.`
              : ""}
          </p>
          <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
            {queueStats.upcomingCount > 0 ? (
              <button
                type="button"
                data-testid="review-ahead-btn"
                onClick={() => setReviewAhead(true)}
                className="inline-flex items-center gap-1.5 rounded-[6px] border border-accent bg-accent-subtle px-3 py-1.5 text-xs font-medium text-accent"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Review Ahead ({queueStats.upcomingCount})</span>
              </button>
            ) : null}
            {selectedConceptId !== "all" ? (
              <button
                type="button"
                onClick={() => {
                  setSelectedConceptId("all");
                  setReviewAhead(false);
                }}
                className="rounded-[6px] border border-hairline bg-canvas px-3 py-1.5 text-xs font-medium text-ink-secondary hover:border-border-strong hover:text-ink"
              >
                Show All Concepts
              </button>
            ) : null}
          </div>
        </section>
      )}
    </main>
  );
}
