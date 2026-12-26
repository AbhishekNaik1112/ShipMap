"""Deterministic FSRS-4.5 spaced repetition scheduler matching TypeScript client."""

from __future__ import annotations

import math
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Literal

from app.database import ensure_utc, utc_now

FsrsState = Literal["new", "learning", "review", "relearning"]
FsrsRating = Literal[1, 2, 3, 4]

W: tuple[float, ...] = (
    0.4,
    0.6,
    2.4,
    5.8,
    4.93,
    0.94,
    0.86,
    0.01,
    1.49,
    0.14,
    0.94,
    2.18,
    0.05,
    0.34,
    1.26,
    0.29,
    2.61,
)

REQUEST_RETENTION = 0.9
MAXIMUM_INTERVAL = 36500
FACTOR = 19.0 / 81.0
DECAY = -0.5

RATING_LABELS: dict[int, str] = {
    1: "Again",
    2: "Hard",
    3: "Good",
    4: "Easy",
}


@dataclass(slots=True)
class FsrsCardSnapshot:
    state: FsrsState
    stability: float
    difficulty: float
    elapsed_days: int
    scheduled_days: int
    reps: int
    lapses: int
    last_review_at: datetime | None
    due_at: datetime
    updated_at: datetime


@dataclass(slots=True)
class ReviewPreviewItem:
    rating: int
    label: str
    state: FsrsState
    scheduled_days: int
    due_at: datetime
    interval_label: str


def clamp(value: float, lo: float, hi: float) -> float:
    return min(hi, max(lo, value))


def init_stability(rating: int) -> float:
    return W[rating - 1]


def init_difficulty(rating: int) -> float:
    return clamp(W[4] - W[5] * (rating - 3), 1.0, 10.0)


def next_difficulty(d: float, rating: int) -> float:
    return clamp(
        W[7] * init_difficulty(4) + (1.0 - W[7]) * (d - W[6] * (rating - 3)),
        1.0,
        10.0,
    )


def forgetting_curve(elapsed_days: int, stability: float) -> float:
    if stability <= 0.0:
        return 0.0
    return (1.0 + FACTOR * elapsed_days / stability) ** DECAY


def next_recall_stability(d: float, s: float, r: float, rating: int) -> float:
    hard_penalty = W[15] if rating == 2 else 1.0
    easy_bonus = W[16] if rating == 4 else 1.0
    return s * (
        math.exp(W[8])
        * (11.0 - d)
        * (s ** (-W[9]))
        * (math.exp((1.0 - r) * W[10]) - 1.0)
        * hard_penalty
        * easy_bonus
        + 1.0
    )


def next_forget_stability(d: float, s: float, r: float) -> float:
    return min(
        s,
        W[11]
        * (d ** (-W[12]))
        * (((s + 1.0) ** W[13]) - 1.0)
        * math.exp((1.0 - r) * W[14]),
    )


def next_interval(stability: float) -> int:
    raw = (stability / FACTOR) * ((REQUEST_RETENTION ** (1.0 / DECAY)) - 1.0)
    rounded = int(raw + 0.5) if raw >= 0.0 else int(raw - 0.5)
    return int(clamp(rounded, 1, MAXIMUM_INTERVAL))


def format_interval(scheduled_days: int, due_at: datetime, now: datetime) -> str:
    if scheduled_days <= 0:
        diff_minutes = max(1, int(((due_at - now).total_seconds() / 60.0) + 0.5))
        if diff_minutes < 60:
            return f"{diff_minutes}m"
        diff_hours = max(1, int((diff_minutes / 60.0) + 0.5))
        return f"{diff_hours}h"
    if scheduled_days < 365:
        return f"{scheduled_days}d"
    years = f"{scheduled_days / 365.0:.1f}"
    if years.endswith(".0"):
        years = years[:-2]
    return f"{years}y"


def new_card_snapshot(now: datetime | None = None) -> FsrsCardSnapshot:
    ts = ensure_utc(now) if now is not None else utc_now()
    return FsrsCardSnapshot(
        state="new",
        stability=0.0,
        difficulty=0.0,
        elapsed_days=0,
        scheduled_days=0,
        reps=0,
        lapses=0,
        last_review_at=None,
        due_at=ts,
        updated_at=ts,
    )


def schedule_card(
    card: FsrsCardSnapshot,
    rating: int,
    now: datetime | None = None,
) -> FsrsCardSnapshot:
    if rating not in (1, 2, 3, 4):
        raise ValueError(f"Rating must be 1..4, got {rating}")

    ts = ensure_utc(now) if now is not None else utc_now()

    if card.state == "new":
        s = init_stability(rating)
        d = init_difficulty(rating)
        if rating == 1:
            return FsrsCardSnapshot(
                state="learning",
                stability=s,
                difficulty=d,
                elapsed_days=0,
                scheduled_days=0,
                reps=1,
                lapses=0,
                last_review_at=ts,
                due_at=ts + timedelta(minutes=1),
                updated_at=ts,
            )
        if rating == 2:
            return FsrsCardSnapshot(
                state="learning",
                stability=s,
                difficulty=d,
                elapsed_days=0,
                scheduled_days=0,
                reps=1,
                lapses=0,
                last_review_at=ts,
                due_at=ts + timedelta(minutes=5),
                updated_at=ts,
            )
        if rating == 3:
            return FsrsCardSnapshot(
                state="learning",
                stability=s,
                difficulty=d,
                elapsed_days=0,
                scheduled_days=0,
                reps=1,
                lapses=0,
                last_review_at=ts,
                due_at=ts + timedelta(minutes=10),
                updated_at=ts,
            )
        scheduled_days = next_interval(s)
        return FsrsCardSnapshot(
            state="review",
            stability=s,
            difficulty=d,
            elapsed_days=0,
            scheduled_days=scheduled_days,
            reps=1,
            lapses=0,
            last_review_at=ts,
            due_at=ts + timedelta(days=scheduled_days),
            updated_at=ts,
        )

    elapsed_days = (
        max(0, int((ts - ensure_utc(card.last_review_at)).total_seconds() // 86400))
        if card.last_review_at is not None
        else 0
    )
    r = forgetting_curve(elapsed_days, card.stability)
    reps = card.reps + 1
    d = next_difficulty(card.difficulty, rating)

    if card.state in ("learning", "relearning"):
        if rating == 1:
            s = next_forget_stability(d, card.stability, r)
            return FsrsCardSnapshot(
                state=card.state,
                stability=s,
                difficulty=d,
                elapsed_days=elapsed_days,
                scheduled_days=0,
                reps=reps,
                lapses=card.lapses,
                last_review_at=ts,
                due_at=ts + timedelta(minutes=5),
                updated_at=ts,
            )
        if rating == 2:
            s = next_recall_stability(d, card.stability, r, 2)
            return FsrsCardSnapshot(
                state=card.state,
                stability=s,
                difficulty=d,
                elapsed_days=elapsed_days,
                scheduled_days=0,
                reps=reps,
                lapses=card.lapses,
                last_review_at=ts,
                due_at=ts + timedelta(minutes=10),
                updated_at=ts,
            )
        s = next_recall_stability(d, card.stability, r, rating)
        scheduled_days = max(next_interval(s), 1) if rating == 4 else next_interval(s)
        return FsrsCardSnapshot(
            state="review",
            stability=s,
            difficulty=d,
            elapsed_days=elapsed_days,
            scheduled_days=scheduled_days,
            reps=reps,
            lapses=card.lapses,
            last_review_at=ts,
            due_at=ts + timedelta(days=scheduled_days),
            updated_at=ts,
        )

    # state == "review"
    if rating == 1:
        s = next_forget_stability(d, card.stability, r)
        return FsrsCardSnapshot(
            state="relearning",
            stability=s,
            difficulty=d,
            elapsed_days=elapsed_days,
            scheduled_days=0,
            reps=reps,
            lapses=card.lapses + 1,
            last_review_at=ts,
            due_at=ts + timedelta(minutes=5),
            updated_at=ts,
        )

    s = next_recall_stability(d, card.stability, r, rating)
    scheduled_days = next_interval(s)
    return FsrsCardSnapshot(
        state="review",
        stability=s,
        difficulty=d,
        elapsed_days=elapsed_days,
        scheduled_days=scheduled_days,
        reps=reps,
        lapses=card.lapses,
        last_review_at=ts,
        due_at=ts + timedelta(days=scheduled_days),
        updated_at=ts,
    )


def preview_ratings(
    card: FsrsCardSnapshot, now: datetime | None = None
) -> dict[str, ReviewPreviewItem]:
    ts = ensure_utc(now) if now is not None else utc_now()
    previews: dict[str, ReviewPreviewItem] = {}
    for rating in (1, 2, 3, 4):
        scheduled = schedule_card(card, rating, ts)
        previews[str(rating)] = ReviewPreviewItem(
            rating=rating,
            label=RATING_LABELS[rating],
            state=scheduled.state,
            scheduled_days=scheduled.scheduled_days,
            due_at=scheduled.due_at,
            interval_label=format_interval(scheduled.scheduled_days, scheduled.due_at, ts),
        )
    return previews
