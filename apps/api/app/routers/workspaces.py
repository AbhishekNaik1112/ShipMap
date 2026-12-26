"""Workspace LWW sync and code snapshots endpoints."""

from __future__ import annotations

from fastapi import APIRouter, Depends
from fastapi.responses import JSONResponse
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import ensure_utc, get_db, utc_now
from app.dependencies import get_current_user
from app.models import CodeSnapshot, User, UserWorkspace
from app.schemas import (
    SnapshotCreateIn,
    SnapshotCreateOut,
    SnapshotOut,
    WorkspaceOut,
    WorkspaceSyncOut,
    WorkspaceUpsertIn,
)
from app.security import ApiError
from app.services.curriculum import get_curriculum_store

router = APIRouter(prefix="/me/workspaces", tags=["workspaces"])


def _resolve_exercise_or_404(raw_exercise_id: str) -> str:
    store = get_curriculum_store()
    canonical_id = store.normalize_exercise_id(raw_exercise_id)
    if canonical_id is None:
        raise ApiError(404, "exercise_not_found", f"Exercise '{raw_exercise_id}' not found.")
    return canonical_id


@router.delete("/{exercise_id:path}/snapshots/{snapshot_id}")
async def delete_snapshot(
    exercise_id: str,
    snapshot_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, object]:
    canonical_id = _resolve_exercise_or_404(exercise_id)
    snap = (
        await db.execute(
            select(CodeSnapshot).where(
                CodeSnapshot.id == snapshot_id,
                CodeSnapshot.user_id == current_user.id,
                CodeSnapshot.exercise_id == canonical_id,
            )
        )
    ).scalar_one_or_none()
    if snap is None:
        raise ApiError(404, "snapshot_not_found", "Snapshot not found.")

    await db.delete(snap)
    await db.commit()
    return {"deleted": True, "id": snapshot_id}


@router.get("/{exercise_id:path}/snapshots")
async def list_snapshots(
    exercise_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, list[SnapshotOut]]:
    canonical_id = _resolve_exercise_or_404(exercise_id)
    rows = (
        await db.execute(
            select(CodeSnapshot)
            .where(
                CodeSnapshot.user_id == current_user.id,
                CodeSnapshot.exercise_id == canonical_id,
            )
            .order_by(CodeSnapshot.created_at.desc())
        )
    ).scalars().all()
    return {"snapshots": [SnapshotOut.model_validate(row) for row in rows]}


@router.post("/{exercise_id:path}/snapshots", response_model=SnapshotCreateOut)
async def create_snapshot(
    exercise_id: str,
    payload: SnapshotCreateIn,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> JSONResponse:
    canonical_id = _resolve_exercise_or_404(exercise_id)
    clean_name = payload.name.strip()
    if not clean_name:
        raise ApiError(400, "invalid_snapshot_name", "Snapshot name must not be empty.")

    if payload.created_at is not None:
        created_at = ensure_utc(payload.created_at)
        existing = (
            await db.execute(
                select(CodeSnapshot).where(
                    CodeSnapshot.user_id == current_user.id,
                    CodeSnapshot.exercise_id == canonical_id,
                    CodeSnapshot.name == clean_name,
                    CodeSnapshot.created_at == created_at,
                )
            )
        ).scalar_one_or_none()
        if existing is not None:
            out = SnapshotCreateOut(
                snapshot=SnapshotOut.model_validate(existing),
                created=False,
            )
            return JSONResponse(status_code=200, content=out.model_dump(mode="json"))
    else:
        created_at = utc_now()

    snap = CodeSnapshot(
        user_id=current_user.id,
        exercise_id=canonical_id,
        name=clean_name,
        files=dict(payload.files),
        created_at=created_at,
    )
    db.add(snap)
    await db.commit()
    await db.refresh(snap)

    out = SnapshotCreateOut(
        snapshot=SnapshotOut.model_validate(snap),
        created=True,
    )
    return JSONResponse(status_code=201, content=out.model_dump(mode="json"))


@router.get("/{exercise_id:path}", response_model=WorkspaceOut)
async def get_workspace(
    exercise_id: str,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> WorkspaceOut:
    canonical_id = _resolve_exercise_or_404(exercise_id)
    ws = (
        await db.execute(
            select(UserWorkspace).where(
                UserWorkspace.user_id == current_user.id,
                UserWorkspace.exercise_id == canonical_id,
            )
        )
    ).scalar_one_or_none()
    if ws is None:
        raise ApiError(
            404,
            "workspace_not_found",
            f"No saved workspace for '{canonical_id}'.",
        )
    return WorkspaceOut.model_validate(ws)


@router.put("/{exercise_id:path}", response_model=WorkspaceSyncOut)
async def upsert_workspace(
    exercise_id: str,
    payload: WorkspaceUpsertIn,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> WorkspaceSyncOut:
    user_id = current_user.id
    canonical_id = _resolve_exercise_or_404(exercise_id)
    client_ts = ensure_utc(payload.updated_at) if payload.updated_at is not None else utc_now()
    base_ts = ensure_utc(payload.base_updated_at) if payload.base_updated_at is not None else None

    async def _select_ws() -> UserWorkspace | None:
        return (
            await db.execute(
                select(UserWorkspace).where(
                    UserWorkspace.user_id == user_id,
                    UserWorkspace.exercise_id == canonical_id,
                )
            )
        ).scalar_one_or_none()

    async def _apply_to_existing(ws: UserWorkspace) -> WorkspaceSyncOut:
        server_ts = ensure_utc(ws.updated_at)
        if client_ts < server_ts:
            return WorkspaceSyncOut(
                workspace=WorkspaceOut.model_validate(ws),
                applied=False,
                conflict=True,
                conflict_reason="server_newer",
                server_updated_at=server_ts,
            )

        conflict = base_ts is not None and base_ts < server_ts
        conflict_reason = "client_overwrote_newer_server" if conflict else None

        ws.files = dict(payload.files)
        ws.active_file_path = payload.active_file_path
        ws.updated_at = client_ts
        await db.commit()
        await db.refresh(ws)

        return WorkspaceSyncOut(
            workspace=WorkspaceOut.model_validate(ws),
            applied=True,
            conflict=conflict,
            conflict_reason=conflict_reason,
            server_updated_at=ws.updated_at,
        )

    ws = await _select_ws()
    if ws is None:
        ws = UserWorkspace(
            user_id=user_id,
            exercise_id=canonical_id,
            files=dict(payload.files),
            active_file_path=payload.active_file_path,
            updated_at=client_ts,
        )
        db.add(ws)
        try:
            await db.commit()
        except IntegrityError:
            await db.rollback()
            existing = await _select_ws()
            if existing is None:
                raise
            return await _apply_to_existing(existing)
        await db.refresh(ws)
        return WorkspaceSyncOut(
            workspace=WorkspaceOut.model_validate(ws),
            applied=True,
            conflict=False,
            conflict_reason=None,
            server_updated_at=ws.updated_at,
        )

    return await _apply_to_existing(ws)
