"""Capacity-bounded LRU cache with monotonic TTL expiration."""

from __future__ import annotations

import time
from collections import OrderedDict
from typing import Any, Callable


class BoundedLRUTTLCache:
    """In-memory bounded LRU + TTL cache backed by OrderedDict."""

    def __init__(
        self,
        capacity: int,
        default_ttl: float,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        if capacity < 1:
            raise ValueError("capacity must be at least 1")
        if default_ttl <= 0:
            raise ValueError("default_ttl must be greater than 0")
        self._capacity = capacity
        self._default_ttl = float(default_ttl)
        self._clock = clock
        self._entries: OrderedDict[str, tuple[Any, float]] = OrderedDict()

    def get(self, key: str, default: Any = None) -> Any:
        """Return fresh value and promote key to MRU, or default on miss/expiry."""
        raise NotImplementedError("Implement BoundedLRUTTLCache.get")

    def set(self, key: str, value: Any, ttl: float | None = None) -> str | None:
        """Insert or update key; return evicted live key name if capacity eviction occurred."""
        raise NotImplementedError("Implement BoundedLRUTTLCache.set")

    def keys(self) -> list[str]:
        """Return live keys ordered from least-recently-used to most-recently-used."""
        raise NotImplementedError("Implement BoundedLRUTTLCache.keys")

    def __len__(self) -> int:
        """Return count of currently live keys."""
        raise NotImplementedError("Implement BoundedLRUTTLCache.__len__")
