"""HMAC-SHA256 verification receipt ingestion for shipmap-cli."""

from __future__ import annotations

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import ensure_utc, get_db, utc_now
from app.dependencies import get_current_user
from app.models import CliSubmission, User, UserProgress
from app.schemas import CliSubmissionOut, CliVerifyIn, CliVerifyOut, ProgressOut
from app.security import ApiError, verify_cli_receipt_signature
from app.services.curriculum import get_curriculum_store

router = APIRouter(prefix="/cli", tags=["cli"])


@router.post("/verify", response_model=CliVerifyOut, status_code=201)
async def verify_cli_receipt(
    payload: CliVerifyIn,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> CliVerifyOut:
    store = get_curriculum_store()
    canonical_id = store.normalize_exercise_id(payload.exercise_id)
    if canonical_id is None:
        raise ApiError(
            404, "exercise_not_found", f"Exercise '{payload.exercise_id}' not found."
        )

    if not verify_cli_receipt_signature(
        receipt_id=payload.receipt_id,
        exercise_id=payload.exercise_id,
        passed=payload.passed,
        exit_code=payload.exit_code,
        stdout_sha256=payload.stdout_sha256,
        verified_at=payload.verified_at,
        signature=payload.signature,
    ):
        raise ApiError(
            403,
            "invalid_receipt_signature",
            "CLI verification receipt HMAC signature is invalid.",
        )

    existing_receipt = (
        await db.execute(
            select(CliSubmission).where(CliSubmission.receipt_id == payload.receipt_id)
        )
    ).scalar_one_or_none()
    if existing_receipt is not None:
        raise ApiError(
            409,
            "duplicate_receipt",
            f"Receipt '{payload.receipt_id}' has already been recorded.",
        )

    user_id = current_user.id
    verified_at = ensure_utc(payload.verified_at)
    now = utc_now()

    def _new_submission() -> CliSubmission:
        return CliSubmission(
            user_id=user_id,
            exercise_id=canonical_id,
            receipt_id=payload.receipt_id,
            passed=payload.passed,
            duration_ms=payload.duration_ms,
            exit_code=payload.exit_code,
            stdout_sha256=payload.stdout_sha256,
            signature=payload.signature.strip(),
            verified_at=verified_at,
            created_at=now,
        )

    def _apply_progress_update(progress: UserProgress) -> None:
        if payload.passed:
            progress.status = "passed"
            progress.completed_at = progress.completed_at or verified_at
        elif progress.status not in ("passed", "self_verified"):
            progress.status = "in_progress"
        if payload.duration_ms is not None:
            progress.last_duration_ms = payload.duration_ms
        progress.updated_at = now

    submission = _new_submission()
    db.add(submission)

    progress = (
        await db.execute(
            select(UserProgress).where(
                UserProgress.user_id == user_id,
                UserProgress.exercise_id == canonical_id,
            )
        )
    ).scalar_one_or_none()

    new_status = "passed" if payload.passed else "in_progress"
    if progress is None:
        progress = UserProgress(
            user_id=user_id,
            exercise_id=canonical_id,
            status=new_status,
            checked_rubric_indices=[],
            last_duration_ms=payload.duration_ms,
            completed_at=verified_at if payload.passed else None,
            updated_at=now,
        )
        db.add(progress)
    else:
        _apply_progress_update(progress)

    try:
        await db.commit()
    except IntegrityError as exc:
        await db.rollback()
        dup = (
            await db.execute(
                select(CliSubmission).where(CliSubmission.receipt_id == payload.receipt_id)
            )
        ).scalar_one_or_none()
        if dup is not None:
            raise ApiError(
                409,
                "duplicate_receipt",
                f"Receipt '{payload.receipt_id}' has already been recorded.",
            ) from exc

        # Concurrent initial UserProgress insert: re-select and update cleanly.
        submission = _new_submission()
        db.add(submission)
        progress = (
            await db.execute(
                select(UserProgress).where(
                    UserProgress.user_id == user_id,
                    UserProgress.exercise_id == canonical_id,
                )
            )
        ).scalar_one_or_none()
        if progress is None:
            progress = UserProgress(
                user_id=user_id,
                exercise_id=canonical_id,
                status=new_status,
                checked_rubric_indices=[],
                last_duration_ms=payload.duration_ms,
                completed_at=verified_at if payload.passed else None,
                updated_at=now,
            )
            db.add(progress)
        else:
            _apply_progress_update(progress)
        try:
            await db.commit()
        except IntegrityError as retry_exc:
            await db.rollback()
            raise ApiError(
                409,
                "duplicate_receipt",
                f"Receipt '{payload.receipt_id}' has already been recorded.",
            ) from retry_exc

    await db.refresh(submission)
    await db.refresh(progress)

    return CliVerifyOut(
        submission=CliSubmissionOut.model_validate(submission),
        progress=ProgressOut.model_validate(progress),
    )
