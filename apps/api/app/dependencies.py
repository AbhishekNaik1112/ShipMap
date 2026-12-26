"""FastAPI dependencies for authentication and cache access."""

from __future__ import annotations

from fastapi import Depends, Request
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.cache import MemoryCacheBackend, RedisCacheBackend, get_cache_backend
from app.config import get_settings
from app.database import get_db
from app.models import User
from app.security import ApiError, verify_session_token


def get_cache() -> MemoryCacheBackend | RedisCacheBackend:
    """Return active cache backend (Redis or in-memory fallback)."""
    return get_cache_backend()


async def get_optional_user(
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> User | None:
    """Return authenticated User from signed session cookie, or None if unauthenticated."""
    settings = get_settings()
    token = request.cookies.get(settings.cookie_name)
    user_id = verify_session_token(token, settings)
    if not user_id:
        return None
    result = await db.execute(select(User).where(User.id == user_id))
    return result.scalar_one_or_none()


async def get_current_user(
    user: User | None = Depends(get_optional_user),
) -> User:
    """Require an authenticated User or raise 401 unauthenticated."""
    if user is None:
        raise ApiError(
            status_code=401,
            code="unauthenticated",
            detail="Authentication required.",
        )
    return user
