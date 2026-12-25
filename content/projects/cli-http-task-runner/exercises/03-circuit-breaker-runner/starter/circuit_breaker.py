"""Three-state circuit breaker with injected monotonic clock."""

from __future__ import annotations

import time
from enum import Enum
from typing import Callable, TypeVar

T = TypeVar("T")


class BreakerState(str, Enum):
    CLOSED = "closed"
    OPEN = "open"
    HALF_OPEN = "half_open"


class CircuitOpenError(RuntimeError):
    """Raised when a call is short-circuited by an open circuit breaker."""


class CircuitBreaker:
    def __init__(
        self,
        *,
        failure_threshold: int = 3,
        cooldown_seconds: float = 10.0,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        self.failure_threshold = failure_threshold
        self.cooldown_seconds = cooldown_seconds
        self.clock = clock
        self._state = BreakerState.CLOSED
        self._failure_count = 0
        self._opened_at: float | None = None

    @property
    def state(self) -> BreakerState:
        """Inspect effective current state, advancing open -> half_open after cooldown."""
        raise NotImplementedError("Implement state property")

    def call(self, fn: Callable[[], T]) -> T:
        """Execute fn under circuit breaker protection."""
        raise NotImplementedError("Implement CircuitBreaker.call")
