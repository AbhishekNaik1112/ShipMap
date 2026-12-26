export type FsrsState = "new" | "learning" | "review" | "relearning";
export type FsrsRating = 1 | 2 | 3 | 4;

export interface FsrsCardState {
  quizItemId: string;
  conceptId: string;
  state: FsrsState;
  stability: number;
  difficulty: number;
  elapsedDays: number;
  scheduledDays: number;
  reps: number;
  lapses: number;
  lastReviewAt?: number;
  dueAt: number;
  updatedAt: number;
}

export interface FsrsReviewPreview {
  rating: FsrsRating;
  label: "Again" | "Hard" | "Good" | "Easy";
  state: FsrsState;
  scheduledDays: number;
  dueAt: number;
  intervalLabel: string;
}

export const FSRS_WEIGHTS = [
  0.4, 0.6, 2.4, 5.8, 4.93, 0.94, 0.86, 0.01, 1.49, 0.14, 0.94, 2.18, 0.05,
  0.34, 1.26, 0.29, 2.61,
] as const;

export const REQUEST_RETENTION = 0.9;
export const MAXIMUM_INTERVAL = 36500;
export const FACTOR = 19.0 / 81.0;
export const DECAY = -0.5;

const DAY_MS = 86_400_000;
const MINUTE_MS = 60_000;

const RATING_LABELS: Record<FsrsRating, "Again" | "Hard" | "Good" | "Easy"> = {
  1: "Again",
  2: "Hard",
  3: "Good",
  4: "Easy",
};

function clamp(value: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, value));
}

export function initStability(rating: FsrsRating): number {
  switch (rating) {
    case 1:
      return FSRS_WEIGHTS[0];
    case 2:
      return FSRS_WEIGHTS[1];
    case 3:
      return FSRS_WEIGHTS[2];
    case 4:
      return FSRS_WEIGHTS[3];
  }
}

export function initDifficulty(rating: FsrsRating): number {
  return clamp(FSRS_WEIGHTS[4] - FSRS_WEIGHTS[5] * (rating - 3), 1.0, 10.0);
}

export function nextDifficulty(d: number, rating: FsrsRating): number {
  return clamp(
    FSRS_WEIGHTS[7] * initDifficulty(4) +
      (1.0 - FSRS_WEIGHTS[7]) * (d - FSRS_WEIGHTS[6] * (rating - 3)),
    1.0,
    10.0
  );
}

export function forgettingCurve(elapsedDays: number, stability: number): number {
  if (stability <= 0) return 0.0;
  return Math.pow(1.0 + (FACTOR * elapsedDays) / stability, DECAY);
}

export function nextRecallStability(
  d: number,
  s: number,
  r: number,
  rating: FsrsRating
): number {
  const hardPenalty = rating === 2 ? FSRS_WEIGHTS[15] : 1.0;
  const easyBonus = rating === 4 ? FSRS_WEIGHTS[16] : 1.0;
  return (
    s *
    (Math.exp(FSRS_WEIGHTS[8]) *
      (11.0 - d) *
      Math.pow(s, -FSRS_WEIGHTS[9]) *
      (Math.exp((1.0 - r) * FSRS_WEIGHTS[10]) - 1.0) *
      hardPenalty *
      easyBonus +
      1.0)
  );
}

export function nextForgetStability(d: number, s: number, r: number): number {
  return Math.min(
    s,
    FSRS_WEIGHTS[11] *
      Math.pow(d, -FSRS_WEIGHTS[12]) *
      (Math.pow(s + 1.0, FSRS_WEIGHTS[13]) - 1.0) *
      Math.exp((1.0 - r) * FSRS_WEIGHTS[14])
  );
}

export function nextInterval(stability: number): number {
  const raw =
    (stability / FACTOR) * (Math.pow(REQUEST_RETENTION, 1.0 / DECAY) - 1.0);
  return clamp(Math.round(raw), 1, MAXIMUM_INTERVAL);
}

export function createNewFsrsCard(
  quizItemId: string,
  conceptId: string,
  nowMs: number = Date.now()
): FsrsCardState {
  return {
    quizItemId,
    conceptId,
    state: "new",
    stability: 0.0,
    difficulty: 0.0,
    elapsedDays: 0,
    scheduledDays: 0,
    reps: 0,
    lapses: 0,
    dueAt: nowMs,
    updatedAt: nowMs,
  };
}

export function scheduleFsrsCard(
  card: FsrsCardState,
  rating: FsrsRating,
  nowMs: number = Date.now()
): FsrsCardState {
  if (card.state === "new") {
    const s = initStability(rating);
    const d = initDifficulty(rating);
    const base = {
      quizItemId: card.quizItemId,
      conceptId: card.conceptId,
      stability: s,
      difficulty: d,
      elapsedDays: 0,
      reps: 1,
      lapses: 0,
      lastReviewAt: nowMs,
      updatedAt: nowMs,
    };

    if (rating === 1) {
      return {
        ...base,
        state: "learning",
        scheduledDays: 0,
        dueAt: nowMs + MINUTE_MS,
      };
    }
    if (rating === 2) {
      return {
        ...base,
        state: "learning",
        scheduledDays: 0,
        dueAt: nowMs + 5 * MINUTE_MS,
      };
    }
    if (rating === 3) {
      return {
        ...base,
        state: "learning",
        scheduledDays: 0,
        dueAt: nowMs + 10 * MINUTE_MS,
      };
    }
    const scheduledDays = nextInterval(s);
    return {
      ...base,
      state: "review",
      scheduledDays,
      dueAt: nowMs + scheduledDays * DAY_MS,
    };
  }

  const elapsedDays =
    card.lastReviewAt !== undefined
      ? Math.max(0, Math.floor((nowMs - card.lastReviewAt) / DAY_MS))
      : 0;
  const r = forgettingCurve(elapsedDays, card.stability);
  const reps = card.reps + 1;
  const d = nextDifficulty(card.difficulty, rating);

  if (card.state === "learning" || card.state === "relearning") {
    if (rating === 1) {
      const s = nextForgetStability(d, card.stability, r);
      return {
        quizItemId: card.quizItemId,
        conceptId: card.conceptId,
        state: card.state,
        stability: s,
        difficulty: d,
        elapsedDays,
        scheduledDays: 0,
        reps,
        lapses: card.lapses,
        lastReviewAt: nowMs,
        dueAt: nowMs + 5 * MINUTE_MS,
        updatedAt: nowMs,
      };
    }
    if (rating === 2) {
      const s = nextRecallStability(d, card.stability, r, 2);
      return {
        quizItemId: card.quizItemId,
        conceptId: card.conceptId,
        state: card.state,
        stability: s,
        difficulty: d,
        elapsedDays,
        scheduledDays: 0,
        reps,
        lapses: card.lapses,
        lastReviewAt: nowMs,
        dueAt: nowMs + 10 * MINUTE_MS,
        updatedAt: nowMs,
      };
    }
    const s = nextRecallStability(d, card.stability, r, rating);
    const scheduledDays =
      rating === 4 ? Math.max(nextInterval(s), 1) : nextInterval(s);
    return {
      quizItemId: card.quizItemId,
      conceptId: card.conceptId,
      state: "review",
      stability: s,
      difficulty: d,
      elapsedDays,
      scheduledDays,
      reps,
      lapses: card.lapses,
      lastReviewAt: nowMs,
      dueAt: nowMs + scheduledDays * DAY_MS,
      updatedAt: nowMs,
    };
  }

  // state === "review"
  if (rating === 1) {
    const s = nextForgetStability(d, card.stability, r);
    return {
      quizItemId: card.quizItemId,
      conceptId: card.conceptId,
      state: "relearning",
      stability: s,
      difficulty: d,
      elapsedDays,
      scheduledDays: 0,
      reps,
      lapses: card.lapses + 1,
      lastReviewAt: nowMs,
      dueAt: nowMs + 5 * MINUTE_MS,
      updatedAt: nowMs,
    };
  }

  const s = nextRecallStability(d, card.stability, r, rating);
  const scheduledDays = nextInterval(s);
  return {
    quizItemId: card.quizItemId,
    conceptId: card.conceptId,
    state: "review",
    stability: s,
    difficulty: d,
    elapsedDays,
    scheduledDays,
    reps,
    lapses: card.lapses,
    lastReviewAt: nowMs,
    dueAt: nowMs + scheduledDays * DAY_MS,
    updatedAt: nowMs,
  };
}

export function formatFsrsInterval(
  scheduledDays: number,
  dueAt: number,
  nowMs: number = Date.now()
): string {
  if (scheduledDays <= 0) {
    const diffMinutes = Math.max(1, Math.round((dueAt - nowMs) / MINUTE_MS));
    if (diffMinutes < 60) {
      return `${diffMinutes}m`;
    }
    const diffHours = Math.max(1, Math.round(diffMinutes / 60));
    return `${diffHours}h`;
  }
  if (scheduledDays < 365) {
    return `${scheduledDays}d`;
  }
  const years = (scheduledDays / 365).toFixed(1).replace(/\.0$/, "");
  return `${years}y`;
}

export function previewFsrsRatings(
  card: FsrsCardState,
  nowMs: number = Date.now()
): Record<FsrsRating, FsrsReviewPreview> {
  const ratings: FsrsRating[] = [1, 2, 3, 4];
  const previews = {} as Record<FsrsRating, FsrsReviewPreview>;
  for (const rating of ratings) {
    const next = scheduleFsrsCard(card, rating, nowMs);
    previews[rating] = {
      rating,
      label: RATING_LABELS[rating],
      state: next.state,
      scheduledDays: next.scheduledDays,
      dueAt: next.dueAt,
      intervalLabel: formatFsrsInterval(next.scheduledDays, next.dueAt, nowMs),
    };
  }
  return previews;
}
