"""In-memory key-value store with monotonic TTL deadlines and lazy expiration."""

from __future__ import annotations

import time
from typing import Any, Callable


class TTLCache:
    """Thread-free key-value cache using lazy read-time TTL expiration."""

    def __init__(
        self,
        default_ttl: float,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        if default_ttl <= 0:
            raise ValueError("default_ttl must be greater than 0")
        self._default_ttl = float(default_ttl)
        self._clock = clock
        self._entries: dict[str, tuple[Any, float]] = {}

    def set(self, key: str, value: Any, ttl: float | None = None) -> None:
        """Store key with value and optional override TTL in seconds."""
        raise NotImplementedError("Implement TTLCache.set")

    def get(self, key: str, default: Any = None) -> Any:
        """Return live value for key, or default if absent or expired."""
        raise NotImplementedError("Implement TTLCache.get")

    def delete(self, key: str) -> bool:
        """Delete key if present and unexpired; return True if removed."""
        raise NotImplementedError("Implement TTLCache.delete")

    def purge_expired(self) -> int:
        """Remove all expired entries and return how many were purged."""
        raise NotImplementedError("Implement TTLCache.purge_expired")

    def __len__(self) -> int:
        """Return count of currently live (unexpired) keys."""
        raise NotImplementedError("Implement TTLCache.__len__")
