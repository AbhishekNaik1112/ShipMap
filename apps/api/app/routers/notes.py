"""Markdown notes endpoints with [[project-slug]] wikilink extraction and search."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import ensure_utc, get_db, utc_now
from app.dependencies import get_current_user
from app.models import User, UserNote
from app.schemas import NoteOut, NoteSyncOut, NoteUpsertIn
from app.security import ApiError
from app.services.curriculum import get_curriculum_store

router = APIRouter(prefix="/me/notes", tags=["notes"])


@router.get("/search")
async def search_notes(
    q: str = Query(default=""),
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, object]:
    rows = (
        await db.execute(
            select(UserNote)
            .where(UserNote.user_id == current_user.id)
            .order_by(UserNote.updated_at.desc())
        )
    ).scalars().all()

    needle = q.strip().lower()
    if needle:
        filtered = [
            row
            for row in rows
            if needle in row.markdown.lower()
            or needle in row.exercise_id.lower()
            or needle in row.project_id.lower()
            or any(needle in str(tag).lower() for tag in (row.linked_projects_array or []))
        ]
    else:
        filtered = list(rows)

    return {
        "query": q.strip(),
        "results": [NoteOut.model_validate(row) for row in filtered],
    }


@router.get("/{exercise_id:path}", response_model=NoteOut)
async def get_note(
    exercise_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> NoteOut:
    store = get_curriculum_store()
    resolved = store.normalize_note_target(exercise_id)
    if resolved is None:
        raise ApiError(
            404,
            "note_target_not_found",
            f"Note target '{exercise_id}' not found.",
        )
    canonical_ex_id, project_id = resolved

    row = (
        await db.execute(
            select(UserNote).where(
                UserNote.user_id == current_user.id,
                UserNote.exercise_id == canonical_ex_id,
            )
        )
    ).scalar_one_or_none()

    if row is None:
        return NoteOut(
            id=None,
            exercise_id=canonical_ex_id,
            project_id=project_id,
            markdown="",
            linked_projects_array=[],
            updated_at=utc_now(),
        )
    return NoteOut.model_validate(row)


@router.put("/{exercise_id:path}", response_model=NoteSyncOut)
async def upsert_note(
    exercise_id: str,
    payload: NoteUpsertIn,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> NoteSyncOut:
    user_id = current_user.id
    store = get_curriculum_store()
    resolved = store.normalize_note_target(exercise_id)
    if resolved is None:
        raise ApiError(
            404,
            "note_target_not_found",
            f"Note target '{exercise_id}' not found.",
        )
    canonical_ex_id, expected_project_id = resolved
    if payload.project_id.strip() != expected_project_id:
        raise ApiError(
            400,
            "project_id_mismatch",
            f"project_id '{payload.project_id}' does not match '{expected_project_id}'.",
        )

    client_ts = ensure_utc(payload.updated_at) if payload.updated_at is not None else utc_now()
    linked_projects = store.extract_linked_projects(payload.markdown)

    async def _select_row() -> UserNote | None:
        return (
            await db.execute(
                select(UserNote).where(
                    UserNote.user_id == user_id,
                    UserNote.exercise_id == canonical_ex_id,
                )
            )
        ).scalar_one_or_none()

    async def _apply_to_existing(row: UserNote) -> NoteSyncOut:
        if client_ts < ensure_utc(row.updated_at):
            return NoteSyncOut(
                note=NoteOut.model_validate(row),
                applied=False,
                conflict=True,
            )

        row.project_id = expected_project_id
        row.markdown = payload.markdown
        row.linked_projects_array = linked_projects
        row.updated_at = client_ts

        await db.commit()
        await db.refresh(row)
        return NoteSyncOut(
            note=NoteOut.model_validate(row),
            applied=True,
            conflict=False,
        )

    row = await _select_row()
    if row is not None:
        return await _apply_to_existing(row)

    row = UserNote(
        user_id=user_id,
        exercise_id=canonical_ex_id,
        project_id=expected_project_id,
        markdown=payload.markdown,
        linked_projects_array=linked_projects,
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
    return NoteSyncOut(
        note=NoteOut.model_validate(row),
        applied=True,
        conflict=False,
    )
