"""AIMD adaptive concurrency limiter and three-state circuit breaker."""

from __future__ import annotations

import threading
import time
from collections.abc import Callable
from dataclasses import dataclass
from typing import Literal

BreakerState = Literal["closed", "open", "half_open"]
Outcome = Literal["success", "transient_error", "client_error"]


@dataclass(frozen=True)
class BreakerSnapshot:
    state: BreakerState
    limit: int
    in_flight: int
    consecutive_failures: int


@dataclass
class ConcurrencyLease:
    lease_id: int
    acquired_in_state: BreakerState
    released: bool = False


class AdaptiveConcurrencyBreaker:
    """Thread-safe AIMD concurrency limiter paired with a 3-state circuit breaker."""

    def __init__(
        self,
        min_limit: int = 2,
        max_limit: int = 32,
        initial_limit: int = 8,
        target_rtt_ms: float = 100.0,
        backoff_factor: float = 0.5,
        failure_threshold: int = 3,
        cooldown_seconds: float = 10.0,
        half_open_max_probes: int = 2,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        if not (1 <= min_limit <= initial_limit <= max_limit):
            raise ValueError("Require 1 <= min_limit <= initial_limit <= max_limit")
        if not (0.0 < backoff_factor < 1.0):
            raise ValueError("backoff_factor must be in (0, 1)")
        if target_rtt_ms <= 0 or failure_threshold < 1 or cooldown_seconds <= 0 or half_open_max_probes < 1:
            raise ValueError("Invalid threshold or timing parameter")

        self.min_limit = min_limit
        self.max_limit = max_limit
        self._limit = float(initial_limit)
        self.target_rtt_ms = float(target_rtt_ms)
        self.backoff_factor = float(backoff_factor)
        self.failure_threshold = failure_threshold
        self.cooldown_seconds = float(cooldown_seconds)
        self.half_open_max_probes = half_open_max_probes
        self._clock = clock
        self._lock = threading.Lock()

        self._state: BreakerState = "closed"
        self._in_flight = 0
        self._consecutive_failures = 0
        self._opened_at = 0.0
        self._half_open_in_flight = 0
        self._half_open_successes = 0
        self._next_lease_id = 1

    def acquire(self) -> ConcurrencyLease | None:
        """Attempt to acquire an execution lease, or return None if shed/open."""
        raise NotImplementedError("Implement AdaptiveConcurrencyBreaker.acquire")

    def release(self, lease: ConcurrencyLease, outcome: Outcome, rtt_ms: float) -> None:
        """Release lease, record outcome/RTT for AIMD, and drive breaker transitions."""
        raise NotImplementedError("Implement AdaptiveConcurrencyBreaker.release")

    def snapshot(self) -> BreakerSnapshot:
        """Return current state, integer concurrency limit, in-flight count, and failures."""
        with self._lock:
            return BreakerSnapshot(
                state=self._state,
                limit=int(self._limit),
                in_flight=self._in_flight,
                consecutive_failures=self._consecutive_failures,
            )
