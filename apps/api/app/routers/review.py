"""FSRS-4.5 daily review queue, rating submission, and bulk LWW sync endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import ensure_utc, get_db, utc_now
from app.dependencies import get_current_user
from app.models import FsrsReviewCard, User
from app.schemas import (
    FsrsCardOut,
    FsrsSingleSyncOut,
    FsrsSyncBatchIn,
    FsrsSyncBatchOut,
    ReviewPreviewOut,
    ReviewQueueItemOut,
    ReviewQueueOut,
    ReviewRatingIn,
    ReviewSubmitOut,
    FsrsCardSyncIn,
)
from app.security import ApiError
from app.services.curriculum import get_curriculum_store
from app.services.fsrs import (
    FsrsCardSnapshot,
    new_card_snapshot,
    preview_ratings,
    schedule_card,
)

router = APIRouter(prefix="/me/review", tags=["review"])


@router.get("/queue", response_model=ReviewQueueOut)
async def get_review_queue(
    limit: int = Query(default=20, ge=1, le=200),
    concept_id: str | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ReviewQueueOut:
    store = get_curriculum_store()
    if concept_id is not None:
        if concept_id not in store.concepts:
            raise ApiError(404, "concept_not_found", f"Concept '{concept_id}' not found.")
        candidate_ids = [
            qid
            for qid in store.ordered_quiz_ids
            if store.quiz_cards[qid].concept_id == concept_id
        ]
    else:
        candidate_ids = list(store.ordered_quiz_ids)

    stmt = select(FsrsReviewCard).where(FsrsReviewCard.user_id == current_user.id)
    if concept_id is not None:
        stmt = stmt.where(FsrsReviewCard.concept_id == concept_id)
    rows = (await db.execute(stmt)).scalars().all()
    cards_by_id = {row.quiz_item_id: row for row in rows}

    now = utc_now()
    due_entries: list[tuple[tuple, ReviewQueueItemOut]] = []
    new_entries: list[tuple[int, ReviewQueueItemOut]] = []

    for qid in candidate_ids:
        meta = store.quiz_cards[qid]
        row = cards_by_id.get(qid)
        if row is None or row.state == "new":
            card_out = FsrsCardOut.model_validate(row) if row is not None else None
            new_entries.append(
                (
                    meta.order_index,
                    ReviewQueueItemOut(
                        quiz_item_id=meta.quiz_item_id,
                        concept_id=meta.concept_id,
                        concept_title=meta.concept_title,
                        tags=meta.tags,
                        question=meta.question,
                        expected_answer=meta.expected_answer,
                        explanation=meta.explanation,
                        common_misconception=meta.common_misconception,
                        sources=meta.sources,
                        status="new",
                        card=card_out,
                    ),
                )
            )
        else:
            due_at = ensure_utc(row.due_at)
            if due_at <= now:
                due_entries.append(
                    (
                        (due_at, meta.order_index),
                        ReviewQueueItemOut(
                            quiz_item_id=meta.quiz_item_id,
                            concept_id=meta.concept_id,
                            concept_title=meta.concept_title,
                            tags=meta.tags,
                            question=meta.question,
                            expected_answer=meta.expected_answer,
                            explanation=meta.explanation,
                            common_misconception=meta.common_misconception,
                            sources=meta.sources,
                            status="due",
                            card=FsrsCardOut.model_validate(row),
                        ),
                    )
                )

    due_entries.sort(key=lambda item: item[0])
    new_entries.sort(key=lambda item: item[0])

    ordered_items = [entry[1] for entry in due_entries] + [entry[1] for entry in new_entries]
    return ReviewQueueOut(
        total_cards=len(candidate_ids),
        due_count=len(due_entries),
        new_count=len(new_entries),
        items=ordered_items[:limit],
    )


@router.post("/sync", response_model=FsrsSyncBatchOut)
async def sync_review_cards(
    payload: FsrsSyncBatchIn,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> FsrsSyncBatchOut:
    user_id = current_user.id
    store = get_curriculum_store()

    # Validate all quiz_item_id values upfront before touching DB.
    normalized_items: list[tuple[str, str, FsrsCardSyncIn]] = []
    for card_in in payload.cards:
        canonical_qid = store.normalize_quiz_item_id(card_in.quiz_item_id)
        if canonical_qid is None:
            raise ApiError(
                404,
                "quiz_item_not_found",
                f"Quiz item '{card_in.quiz_item_id}' not found.",
            )
        concept_id = store.quiz_cards[canonical_qid].concept_id
        normalized_items.append((canonical_qid, concept_id, card_in))

    async def _run_batch() -> tuple[int, int]:
        existing_rows = (
            await db.execute(
                select(FsrsReviewCard).where(FsrsReviewCard.user_id == user_id)
            )
        ).scalars().all()
        by_qid = {row.quiz_item_id: row for row in existing_rows}

        applied_count = 0
        conflict_count = 0

        for canonical_qid, concept_id, card_in in normalized_items:
            client_updated = ensure_utc(card_in.updated_at)
            due_at = ensure_utc(card_in.due_at)
            last_review_at = (
                ensure_utc(card_in.last_review_at)
                if card_in.last_review_at is not None
                else None
            )

            existing = by_qid.get(canonical_qid)
            if existing is not None and client_updated < ensure_utc(existing.updated_at):
                conflict_count += 1
                continue

            applied_count += 1
            if existing is None:
                row = FsrsReviewCard(
                    user_id=user_id,
                    quiz_item_id=canonical_qid,
                    concept_id=concept_id,
                    state=card_in.state,
                    stability=card_in.stability,
                    difficulty=card_in.difficulty,
                    elapsed_days=card_in.elapsed_days,
                    scheduled_days=card_in.scheduled_days,
                    reps=card_in.reps,
                    lapses=card_in.lapses,
                    last_review_at=last_review_at,
                    due_at=due_at,
                    updated_at=client_updated,
                )
                db.add(row)
                by_qid[canonical_qid] = row
            else:
                existing.state = card_in.state
                existing.stability = card_in.stability
                existing.difficulty = card_in.difficulty
                existing.elapsed_days = card_in.elapsed_days
                existing.scheduled_days = card_in.scheduled_days
                existing.reps = card_in.reps
                existing.lapses = card_in.lapses
                existing.last_review_at = last_review_at
                existing.due_at = due_at
                existing.updated_at = client_updated

        await db.commit()
        return applied_count, conflict_count

    try:
        applied_count, conflict_count = await _run_batch()
    except IntegrityError:
        await db.rollback()
        applied_count, conflict_count = await _run_batch()

    all_user_cards = (
        await db.execute(
            select(FsrsReviewCard)
            .where(FsrsReviewCard.user_id == user_id)
            .order_by(FsrsReviewCard.concept_id.asc(), FsrsReviewCard.quiz_item_id.asc())
        )
    ).scalars().all()

    return FsrsSyncBatchOut(
        cards=[FsrsCardOut.model_validate(row) for row in all_user_cards],
        applied_count=applied_count,
        conflict_count=conflict_count,
    )


@router.put("/{quiz_item_id}", response_model=FsrsSingleSyncOut)
async def upsert_single_review_card(
    quiz_item_id: str,
    payload: FsrsCardSyncIn,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> FsrsSingleSyncOut:
    user_id = current_user.id
    store = get_curriculum_store()
    canonical_qid = store.normalize_quiz_item_id(quiz_item_id)
    if canonical_qid is None:
        raise ApiError(
            404, "quiz_item_not_found", f"Quiz item '{quiz_item_id}' not found."
        )

    payload_qid = store.normalize_quiz_item_id(payload.quiz_item_id)
    if payload_qid is not None and payload_qid != canonical_qid:
        raise ApiError(
            400,
            "quiz_item_mismatch",
            f"Payload quiz_item_id '{payload.quiz_item_id}' does not match path.",
        )

    concept_id = store.quiz_cards[canonical_qid].concept_id
    client_updated = ensure_utc(payload.updated_at)
    due_at = ensure_utc(payload.due_at)
    last_review_at = (
        ensure_utc(payload.last_review_at)
        if payload.last_review_at is not None
        else None
    )

    async def _select_row() -> FsrsReviewCard | None:
        return (
            await db.execute(
                select(FsrsReviewCard).where(
                    FsrsReviewCard.user_id == user_id,
                    FsrsReviewCard.quiz_item_id == canonical_qid,
                )
            )
        ).scalar_one_or_none()

    async def _apply_to_existing(row: FsrsReviewCard) -> FsrsSingleSyncOut:
        if client_updated < ensure_utc(row.updated_at):
            return FsrsSingleSyncOut(
                card=FsrsCardOut.model_validate(row),
                applied=False,
                conflict=True,
            )

        row.state = payload.state
        row.stability = payload.stability
        row.difficulty = payload.difficulty
        row.elapsed_days = payload.elapsed_days
        row.scheduled_days = payload.scheduled_days
        row.reps = payload.reps
        row.lapses = payload.lapses
        row.last_review_at = last_review_at
        row.due_at = due_at
        row.updated_at = client_updated

        await db.commit()
        await db.refresh(row)
        return FsrsSingleSyncOut(
            card=FsrsCardOut.model_validate(row),
            applied=True,
            conflict=False,
        )

    row = await _select_row()
    if row is not None:
        return await _apply_to_existing(row)

    row = FsrsReviewCard(
        user_id=user_id,
        quiz_item_id=canonical_qid,
        concept_id=concept_id,
        state=payload.state,
        stability=payload.stability,
        difficulty=payload.difficulty,
        elapsed_days=payload.elapsed_days,
        scheduled_days=payload.scheduled_days,
        reps=payload.reps,
        lapses=payload.lapses,
        last_review_at=last_review_at,
        due_at=due_at,
        updated_at=client_updated,
    )
    db.add(row)
    try:
        await db.commit()
    except IntegrityError:
        await db.rollback()
        existing = await _select_row()
        if existing is None:
            raise
        return await _apply_to_existing(existing)

    await db.refresh(row)
    return FsrsSingleSyncOut(
        card=FsrsCardOut.model_validate(row),
        applied=True,
        conflict=False,
    )


@router.post("/{quiz_item_id}", response_model=ReviewSubmitOut)
async def submit_review_rating(
    quiz_item_id: str,
    payload: ReviewRatingIn,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ReviewSubmitOut:
    user_id = current_user.id
    store = get_curriculum_store()
    canonical_qid = store.normalize_quiz_item_id(quiz_item_id)
    if canonical_qid is None:
        raise ApiError(
            404, "quiz_item_not_found", f"Quiz item '{quiz_item_id}' not found."
        )
    concept_id = store.quiz_cards[canonical_qid].concept_id

    async def _select_row() -> FsrsReviewCard | None:
        return (
            await db.execute(
                select(FsrsReviewCard).where(
                    FsrsReviewCard.user_id == user_id,
                    FsrsReviewCard.quiz_item_id == canonical_qid,
                )
            )
        ).scalar_one_or_none()

    def _snapshot_from_row(row: FsrsReviewCard) -> FsrsCardSnapshot:
        return FsrsCardSnapshot(
            state=row.state,  # type: ignore[arg-type]
            stability=row.stability,
            difficulty=row.difficulty,
            elapsed_days=row.elapsed_days,
            scheduled_days=row.scheduled_days,
            reps=row.reps,
            lapses=row.lapses,
            last_review_at=row.last_review_at,
            due_at=row.due_at,
            updated_at=row.updated_at,
        )

    def _write_snapshot(row: FsrsReviewCard, snap: FsrsCardSnapshot) -> None:
        row.state = snap.state
        row.stability = snap.stability
        row.difficulty = snap.difficulty
        row.elapsed_days = snap.elapsed_days
        row.scheduled_days = snap.scheduled_days
        row.reps = snap.reps
        row.lapses = snap.lapses
        row.last_review_at = snap.last_review_at
        row.due_at = snap.due_at
        row.updated_at = snap.updated_at

    now = utc_now()
    row = await _select_row()
    if row is None:
        next_snap = schedule_card(new_card_snapshot(now), payload.rating, now)
        row = FsrsReviewCard(
            user_id=user_id,
            quiz_item_id=canonical_qid,
            concept_id=concept_id,
            state=next_snap.state,
            stability=next_snap.stability,
            difficulty=next_snap.difficulty,
            elapsed_days=next_snap.elapsed_days,
            scheduled_days=next_snap.scheduled_days,
            reps=next_snap.reps,
            lapses=next_snap.lapses,
            last_review_at=next_snap.last_review_at,
            due_at=next_snap.due_at,
            updated_at=next_snap.updated_at,
        )
        db.add(row)
        try:
            await db.commit()
        except IntegrityError:
            await db.rollback()
            existing = await _select_row()
            if existing is None:
                raise
            now = utc_now()
            next_snap = schedule_card(_snapshot_from_row(existing), payload.rating, now)
            _write_snapshot(existing, next_snap)
            await db.commit()
            row = existing
    else:
        next_snap = schedule_card(_snapshot_from_row(row), payload.rating, now)
        _write_snapshot(row, next_snap)
        await db.commit()

    await db.refresh(row)

    raw_previews = preview_ratings(next_snap, now)
    previews_out = {
        k: ReviewPreviewOut(
            rating=p.rating,
            label=p.label,
            state=p.state,
            scheduled_days=p.scheduled_days,
            due_at=p.due_at,
            interval_label=p.interval_label,
        )
        for k, p in raw_previews.items()
    }
    return ReviewSubmitOut(
        card=FsrsCardOut.model_validate(row),
        previews=previews_out,
    )
