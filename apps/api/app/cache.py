"""Redis asyncio cache & sliding-window rate limiter with in-memory fallback."""

from __future__ import annotations

import json
import math
import time
import uuid
from collections import deque
from threading import Lock
from typing import Any

from redis.asyncio import Redis

from app.config import get_settings


class MemoryCacheBackend:
    """Thread-safe / event-loop-agnostic in-memory TTL + sliding-window store."""

    backend_name = "memory"

    def __init__(self) -> None:
        self._lock = Lock()
        self._kv: dict[str, tuple[str, float]] = {}
        self._windows: dict[str, deque[float]] = {}

    def _purge_expired_locked(self, now: float) -> None:
        expired = [k for k, (_, exp) in self._kv.items() if exp <= now]
        for k in expired:
            del self._kv[k]

    async def get_json(self, key: str) -> Any | None:
        now = time.monotonic()
        with self._lock:
            entry = self._kv.get(key)
            if entry is None:
                return None
            raw, expires_at = entry
            if expires_at <= now:
                del self._kv[key]
                return None
            return json.loads(raw)

    async def set_json(self, key: str, value: Any, ttl_seconds: int) -> None:
        now = time.monotonic()
        raw = json.dumps(value)
        with self._lock:
            if len(self._kv) > 2048:
                self._purge_expired_locked(now)
            self._kv[key] = (raw, now + max(1, ttl_seconds))

    async def pop_json(self, key: str) -> Any | None:
        now = time.monotonic()
        with self._lock:
            entry = self._kv.pop(key, None)
            if entry is None:
                return None
            raw, expires_at = entry
            if expires_at <= now:
                return None
            return json.loads(raw)

    async def delete(self, key: str) -> None:
        with self._lock:
            self._kv.pop(key, None)

    async def check_sliding_window(
        self, key: str, limit: int, window_seconds: int
    ) -> tuple[bool, int, int]:
        now = time.time()
        cutoff = now - window_seconds
        with self._lock:
            bucket = self._windows.setdefault(key, deque())
            while bucket and bucket[0] <= cutoff:
                bucket.popleft()
            if len(bucket) >= limit:
                oldest = bucket[0]
                retry_after = max(1, int(math.ceil((oldest + window_seconds) - now)))
                return False, 0, retry_after
            bucket.append(now)
            remaining = max(0, limit - len(bucket))
            return True, remaining, 0

    def clear(self) -> None:
        with self._lock:
            self._kv.clear()
            self._windows.clear()


class RedisCacheBackend:
    """Async Redis backend for caching and atomic sliding-window rate limiting."""

    backend_name = "redis"

    def __init__(self, redis_url: str) -> None:
        self._client: Redis = Redis.from_url(redis_url, decode_responses=True)

    async def get_json(self, key: str) -> Any | None:
        raw = await self._client.get(key)
        if raw is None:
            return None
        return json.loads(raw)

    async def set_json(self, key: str, value: Any, ttl_seconds: int) -> None:
        await self._client.set(key, json.dumps(value), ex=max(1, ttl_seconds))

    async def pop_json(self, key: str) -> Any | None:
        raw = await self._client.getdel(key)
        if raw is None:
            return None
        return json.loads(raw)

    async def delete(self, key: str) -> None:
        await self._client.delete(key)

    async def check_sliding_window(
        self, key: str, limit: int, window_seconds: int
    ) -> tuple[bool, int, int]:
        now = time.time()
        cutoff = now - window_seconds
        member = f"{now:.6f}:{uuid.uuid4().hex}"
        async with self._client.pipeline(transaction=True) as pipe:
            pipe.zremrangebyscore(key, 0, cutoff)
            pipe.zcard(key)
            pipe.zrange(key, 0, 0, withscores=True)
            _, count, oldest = await pipe.execute()

        if int(count) >= limit:
            oldest_score = float(oldest[0][1]) if oldest else now
            retry_after = max(1, int(math.ceil((oldest_score + window_seconds) - now)))
            return False, 0, retry_after

        async with self._client.pipeline(transaction=True) as pipe:
            pipe.zadd(key, {member: now})
            pipe.expire(key, window_seconds + 1)
            await pipe.execute()

        remaining = max(0, limit - (int(count) + 1))
        return True, remaining, 0

    async def close(self) -> None:
        await self._client.aclose()


_memory_cache = MemoryCacheBackend()
_redis_lock = Lock()
_redis_clients: dict[str, RedisCacheBackend] = {}


def get_cache_backend() -> MemoryCacheBackend | RedisCacheBackend:
    """Return RedisCacheBackend if REDIS_URL is configured, else in-memory fallback."""
    settings = get_settings()
    if settings.redis_configured:
        url = settings.redis_url.strip()
        with _redis_lock:
            backend = _redis_clients.get(url)
            if backend is None:
                backend = RedisCacheBackend(url)
                _redis_clients[url] = backend
            return backend
    return _memory_cache


def reset_memory_cache() -> None:
    """Clear in-memory cache and rate-limit buckets (useful in tests)."""
    _memory_cache.clear()
