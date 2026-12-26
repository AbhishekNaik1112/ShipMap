"""Tier 2 stateless sandbox execution proxy with 20/min sliding-window rate limit."""

from __future__ import annotations

import httpx
from fastapi import APIRouter, Depends

from app.cache import MemoryCacheBackend, RedisCacheBackend
from app.config import get_settings
from app.dependencies import get_cache, get_current_user
from app.models import User
from app.schemas import ExecuteRunIn
from app.security import ApiError
from app.services.curriculum import get_curriculum_store

router = APIRouter(prefix="/execute", tags=["execute"])

_RATE_LIMIT_RUNS = 20
_RATE_LIMIT_WINDOW_SECONDS = 60


@router.post("/run")
async def execute_run(
    payload: ExecuteRunIn,
    current_user: User = Depends(get_current_user),
    cache: MemoryCacheBackend | RedisCacheBackend = Depends(get_cache),
) -> dict[str, object]:
    store = get_curriculum_store()
    canonical_id = store.normalize_exercise_id(payload.exercise_id)
    if canonical_id is None:
        raise ApiError(
            404, "exercise_not_found", f"Exercise '{payload.exercise_id}' not found."
        )

    allowed, _remaining, retry_after = await cache.check_sliding_window(
        f"ratelimit:execute:{current_user.id}",
        limit=_RATE_LIMIT_RUNS,
        window_seconds=_RATE_LIMIT_WINDOW_SECONDS,
    )
    if not allowed:
        raise ApiError(
            429,
            "rate_limit_exceeded",
            "Execution rate limit exceeded (20 runs per 60 seconds).",
            headers={"Retry-After": str(retry_after)},
            extra={"retry_after_seconds": retry_after},
        )

    settings = get_settings()
    if not settings.sandbox_configured:
        raise ApiError(
            503,
            "sandbox_unconfigured",
            "Tier 2 cloud execution sandbox is not configured (SANDBOX_URL unset).",
        )

    target_url = f"{settings.sandbox_url.rstrip('/')}/run"
    try:
        async with httpx.AsyncClient(timeout=float(payload.timeout_seconds) + 5.0) as client:
            upstream = await client.post(
                target_url,
                json={
                    "exercise_id": canonical_id,
                    "files": payload.files,
                    "language": payload.language,
                    "timeout_seconds": payload.timeout_seconds,
                },
            )
    except httpx.HTTPError as exc:
        raise ApiError(
            502,
            "sandbox_unreachable",
            f"Sandbox execution request failed: {exc}",
        ) from exc

    if upstream.status_code >= 500:
        raise ApiError(
            502,
            "sandbox_upstream_error",
            f"Sandbox returned status {upstream.status_code}.",
        )

    try:
        data = upstream.json()
    except ValueError as exc:
        raise ApiError(
            502,
            "sandbox_invalid_response",
            "Sandbox returned non-JSON response.",
        ) from exc

    if not isinstance(data, dict):
        return {"result": data}
    return data
