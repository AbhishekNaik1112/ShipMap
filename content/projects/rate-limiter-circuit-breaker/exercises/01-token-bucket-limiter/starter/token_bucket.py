"""Deterministic per-key token bucket rate limiter."""

from __future__ import annotations

import threading
import time
from collections.abc import Callable
from dataclasses import dataclass


@dataclass(frozen=True)
class RateLimitDecision:
    allowed: bool
    remaining: float
    retry_after_seconds: float


@dataclass
class _BucketState:
    tokens: float
    last_refill_at: float


class TokenBucketLimiter:
    """Lazy-refill per-key token bucket rate limiter."""

    def __init__(
        self,
        capacity: float,
        refill_rate: float,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        if capacity <= 0 or refill_rate <= 0:
            raise ValueError("capacity and refill_rate must be positive")
        self.capacity = float(capacity)
        self.refill_rate = float(refill_rate)
        self._clock = clock
        self._lock = threading.Lock()
        self._buckets: dict[str, _BucketState] = {}

    def allow(self, key: str, cost: float = 1.0) -> RateLimitDecision:
        """Attempt to consume `cost` tokens for `key`."""
        raise NotImplementedError("Implement TokenBucketLimiter.allow")

    def peek(self, key: str) -> float:
        """Return currently available tokens for `key` without consuming."""
        raise NotImplementedError("Implement TokenBucketLimiter.peek")
