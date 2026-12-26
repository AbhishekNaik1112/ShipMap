"""User exercise progress endpoints with LWW reconciliation."""

from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import ensure_utc, get_db, utc_now
from app.dependencies import get_current_user
from app.models import User, UserProgress
from app.schemas import ProgressOut, ProgressSyncOut, ProgressUpsertIn
from app.security import ApiError
from app.services.curriculum import get_curriculum_store

router = APIRouter(prefix="/me/progress", tags=["progress"])


def _resolve_exercise_or_404(raw_exercise_id: str) -> str:
    store = get_curriculum_store()
    canonical_id = store.normalize_exercise_id(raw_exercise_id)
    if canonical_id is None:
        raise ApiError(404, "exercise_not_found", f"Exercise '{raw_exercise_id}' not found.")
    return canonical_id


@router.get("")
async def list_progress(
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, list[ProgressOut]]:
    rows = (
        await db.execute(
            select(UserProgress)
            .where(UserProgress.user_id == current_user.id)
            .order_by(UserProgress.updated_at.desc())
        )
    ).scalars().all()
    return {"progress": [ProgressOut.model_validate(row) for row in rows]}


@router.get("/{exercise_id:path}", response_model=ProgressOut)
async def get_exercise_progress(
    exercise_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ProgressOut:
    canonical_id = _resolve_exercise_or_404(exercise_id)
    row = (
        await db.execute(
            select(UserProgress).where(
                UserProgress.user_id == current_user.id,
                UserProgress.exercise_id == canonical_id,
            )
        )
    ).scalar_one_or_none()
    if row is None:
        return ProgressOut(
            id=None,
            exercise_id=canonical_id,
            status="not_started",
            checked_rubric_indices=[],
            last_duration_ms=None,
            completed_at=None,
            updated_at=utc_now(),
        )
    return ProgressOut.model_validate(row)


@router.put("/{exercise_id:path}", response_model=ProgressSyncOut)
async def upsert_exercise_progress(
    exercise_id: str,
    payload: ProgressUpsertIn,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> ProgressSyncOut:
    user_id = current_user.id
    canonical_id = _resolve_exercise_or_404(exercise_id)
    client_ts = ensure_utc(payload.updated_at) if payload.updated_at is not None else utc_now()
    cleaned_rubric = sorted({idx for idx in payload.checked_rubric_indices if idx >= 0})

    async def _select_row() -> UserProgress | None:
        return (
            await db.execute(
                select(UserProgress).where(
                    UserProgress.user_id == user_id,
                    UserProgress.exercise_id == canonical_id,
                )
            )
        ).scalar_one_or_none()

    async def _apply_to_existing(row: UserProgress) -> ProgressSyncOut:
        if client_ts < ensure_utc(row.updated_at):
            return ProgressSyncOut(
                progress=ProgressOut.model_validate(row),
                applied=False,
                conflict=True,
            )

        row.status = payload.status
        row.checked_rubric_indices = cleaned_rubric
        if payload.last_duration_ms is not None:
            row.last_duration_ms = payload.last_duration_ms
        if payload.status in ("passed", "self_verified"):
            row.completed_at = row.completed_at or client_ts
        elif payload.status == "not_started":
            row.completed_at = None
        row.updated_at = client_ts

        await db.commit()
        await db.refresh(row)
        return ProgressSyncOut(
            progress=ProgressOut.model_validate(row),
            applied=True,
            conflict=False,
        )

    row = await _select_row()
    if row is not None:
        return await _apply_to_existing(row)

    completed_at = client_ts if payload.status in ("passed", "self_verified") else None
    row = UserProgress(
        user_id=user_id,
        exercise_id=canonical_id,
        status=payload.status,
        checked_rubric_indices=cleaned_rubric,
        last_duration_ms=payload.last_duration_ms,
        completed_at=completed_at,
        updated_at=client_ts,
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
    return ProgressSyncOut(
        progress=ProgressOut.model_validate(row),
        applied=True,
        conflict=False,
    )
