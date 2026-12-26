"""O(1)-memory sliding window counter rate limiter."""

from __future__ import annotations

import math
import threading
import time
from collections.abc import Callable
from dataclasses import dataclass


@dataclass(frozen=True)
class SlidingWindowDecision:
    allowed: bool
    estimated_count: float
    remaining: float
    retry_after_seconds: float


@dataclass
class _WindowState:
    window_index: int
    curr_count: int
    prev_count: int


class SlidingWindowCounterLimiter:
    """Weighted two-bucket sliding window rate limiter with stale-key pruning."""

    def __init__(
        self,
        limit: int,
        window_seconds: float,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        if limit < 1 or window_seconds <= 0:
            raise ValueError("limit must be >= 1 and window_seconds must be > 0")
        self.limit = int(limit)
        self.window_seconds = float(window_seconds)
        self._clock = clock
        self._lock = threading.Lock()
        self._states: dict[str, _WindowState] = {}

    def allow(self, key: str) -> SlidingWindowDecision:
        """Evaluate and record one request for `key` in the sliding window."""
        raise NotImplementedError("Implement SlidingWindowCounterLimiter.allow")

    def prune_stale(self) -> int:
        """Evict keys inactive for at least two full windows and return evicted count."""
        raise NotImplementedError("Implement SlidingWindowCounterLimiter.prune_stale")

    def active_keys(self) -> int:
        """Return count of keys currently stored."""
        with self._lock:
            return len(self._states)
