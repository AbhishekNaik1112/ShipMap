"""Health check router."""

from __future__ import annotations

import sqlalchemy as sa
from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.cache import MemoryCacheBackend, RedisCacheBackend
from app.config import get_settings
from app.database import get_db
from app.dependencies import get_cache

router = APIRouter(tags=["health"])


@router.get("/health")
async def health_check(
    db: AsyncSession = Depends(get_db),
    cache: MemoryCacheBackend | RedisCacheBackend = Depends(get_cache),
) -> dict[str, object]:
    """Verify API, database connectivity, and optional integrations."""
    await db.execute(sa.text("SELECT 1"))
    settings = get_settings()
    return {
        "status": "ok",
        "service": "shipmap-api",
        "version": "0.2.0",
        "database": "ok",
        "cache_backend": cache.backend_name,
        "github_oauth_configured": settings.github_oauth_configured,
        "sandbox_configured": settings.sandbox_configured,
    }
