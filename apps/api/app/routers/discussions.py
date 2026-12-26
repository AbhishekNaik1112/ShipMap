"""Exercise Q&A discussions, solution showcases, and 1-vote-per-user upvotes."""

from __future__ import annotations

import asyncio
from weakref import WeakKeyDictionary

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm.attributes import flag_modified

from app.config import get_settings
from app.database import get_db, utc_now
from app.dependencies import get_current_user, get_optional_user
from app.models import Discussion, User, UserProgress
from app.schemas import (
    DiscussionCreateIn,
    DiscussionCreateOut,
    DiscussionListOut,
    DiscussionOut,
    DiscussionUpvoteOut,
)
from app.security import ApiError
from app.services.curriculum import get_curriculum_store

router = APIRouter(tags=["discussions"])

_LOOP_UPVOTE_LOCKS: WeakKeyDictionary[
    asyncio.AbstractEventLoop, dict[tuple[str, str], asyncio.Lock]
] = WeakKeyDictionary()


def _get_sqlite_upvote_lock(database_url: str, discussion_id: str) -> asyncio.Lock:
    loop = asyncio.get_running_loop()
    locks = _LOOP_UPVOTE_LOCKS.get(loop)
    if locks is None:
        locks = {}
        _LOOP_UPVOTE_LOCKS[loop] = locks
    key = (database_url, discussion_id)
    lock = locks.get(key)
    if lock is None:
        lock = asyncio.Lock()
        locks[key] = lock
    return lock


def _to_discussion_out(
    row: Discussion,
    author_username: str,
    author_verified: bool,
    viewer_id: str | None,
) -> DiscussionOut:
    upvoters = list(row.upvoter_user_ids or [])
    return DiscussionOut(
        id=row.id,
        user_id=row.user_id,
        author_username=author_username,
        author_verified=author_verified,
        exercise_slug=row.exercise_slug,
        title=row.title,
        body=row.body,
        is_solution_showcase=row.is_solution_showcase,
        upvote_count=row.upvote_count,
        viewer_has_upvoted=(viewer_id in upvoters) if viewer_id else False,
        created_at=row.created_at,
        updated_at=row.updated_at,
    )


@router.get("/exercises/{slug:path}/discussions", response_model=DiscussionListOut)
async def list_discussions(
    slug: str,
    showcase_only: bool | None = Query(default=None),
    viewer: User | None = Depends(get_optional_user),
    db: AsyncSession = Depends(get_db),
) -> DiscussionListOut:
    store = get_curriculum_store()
    canonical_id = store.normalize_exercise_id(slug)
    if canonical_id is None:
        raise ApiError(404, "exercise_not_found", f"Exercise '{slug}' not found.")

    stmt = (
        select(Discussion, User.username, UserProgress.status)
        .join(User, User.id == Discussion.user_id)
        .outerjoin(
            UserProgress,
            (UserProgress.user_id == Discussion.user_id)
            & (UserProgress.exercise_id == canonical_id),
        )
        .where(Discussion.exercise_slug == canonical_id)
    )
    if showcase_only is True:
        stmt = stmt.where(Discussion.is_solution_showcase.is_(True))
    elif showcase_only is False:
        stmt = stmt.where(Discussion.is_solution_showcase.is_(False))

    stmt = stmt.order_by(Discussion.upvote_count.desc(), Discussion.created_at.desc())
    rows = (await db.execute(stmt)).all()

    viewer_id = viewer.id if viewer else None
    items = [
        _to_discussion_out(
            disc,
            username,
            prog_status in ("passed", "self_verified"),
            viewer_id,
        )
        for disc, username, prog_status in rows
    ]
    return DiscussionListOut(exercise_id=canonical_id, discussions=items)


@router.post(
    "/exercises/{slug:path}/discussions",
    response_model=DiscussionCreateOut,
    status_code=201,
)
async def create_discussion(
    slug: str,
    payload: DiscussionCreateIn,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> DiscussionCreateOut:
    store = get_curriculum_store()
    canonical_id = store.normalize_exercise_id(slug)
    if canonical_id is None:
        raise ApiError(404, "exercise_not_found", f"Exercise '{slug}' not found.")

    now = utc_now()
    disc = Discussion(
        user_id=current_user.id,
        exercise_slug=canonical_id,
        title=payload.title.strip(),
        body=payload.body.strip(),
        is_solution_showcase=payload.is_solution_showcase,
        upvote_count=0,
        upvoter_user_ids=[],
        created_at=now,
        updated_at=now,
    )
    db.add(disc)
    await db.commit()
    await db.refresh(disc)

    prog_status = (
        await db.execute(
            select(UserProgress.status).where(
                UserProgress.user_id == current_user.id,
                UserProgress.exercise_id == canonical_id,
            )
        )
    ).scalar_one_or_none()

    return DiscussionCreateOut(
        discussion=_to_discussion_out(
            disc,
            current_user.username,
            prog_status in ("passed", "self_verified"),
            current_user.id,
        )
    )


@router.post("/discussions/{discussion_id}/upvote", response_model=DiscussionUpvoteOut)
async def toggle_discussion_upvote(
    discussion_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> DiscussionUpvoteOut:
    viewer_id = current_user.id
    bind = db.get_bind()
    is_sqlite = bind.dialect.name == "sqlite"

    async def _run_toggle() -> tuple[Discussion, str, str | None, bool]:
        # End any implicit read transaction started by get_current_user so the
        # row read sees the latest committed state under lock.
        await db.rollback()

        stmt = select(Discussion).where(Discussion.id == discussion_id)
        if not is_sqlite:
            stmt = stmt.with_for_update()

        disc = (await db.execute(stmt)).scalar_one_or_none()
        if disc is None:
            raise ApiError(404, "discussion_not_found", "Discussion post not found.")

        upvoters = list(disc.upvoter_user_ids or [])
        if viewer_id in upvoters:
            next_upvoters = [uid for uid in upvoters if uid != viewer_id]
            upvoted = False
        else:
            next_upvoters = [*upvoters, viewer_id]
            upvoted = True

        disc.upvoter_user_ids = next_upvoters
        flag_modified(disc, "upvoter_user_ids")
        disc.upvote_count = len(next_upvoters)
        disc.updated_at = utc_now()
        await db.commit()
        await db.refresh(disc)

        author_username = (
            await db.execute(select(User.username).where(User.id == disc.user_id))
        ).scalar_one()
        prog_status = (
            await db.execute(
                select(UserProgress.status).where(
                    UserProgress.user_id == disc.user_id,
                    UserProgress.exercise_id == disc.exercise_slug,
                )
            )
        ).scalar_one_or_none()
        return disc, author_username, prog_status, upvoted

    if is_sqlite:
        lock = _get_sqlite_upvote_lock(get_settings().database_url, discussion_id)
        async with lock:
            disc, author_username, prog_status, upvoted = await _run_toggle()
    else:
        disc, author_username, prog_status, upvoted = await _run_toggle()

    return DiscussionUpvoteOut(
        discussion=_to_discussion_out(
            disc,
            author_username,
            prog_status in ("passed", "self_verified"),
            viewer_id,
        ),
        upvoted=upvoted,
    )
