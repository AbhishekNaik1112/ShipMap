"""Contract tests for sliding window counter rate limiter."""

from __future__ import annotations

import pytest

from sliding_window import SlidingWindowCounterLimiter


class FakeClock:
    def __init__(self, initial: float = 0.0) -> None:
        self.now = initial

    def __call__(self) -> float:
        return self.now

    def advance(self, seconds: float) -> None:
        self.now += seconds


def test_prevents_boundary_double_burst() -> None:
    clock = FakeClock(55.0)
    limiter = SlidingWindowCounterLimiter(limit=10, window_seconds=60.0, clock=clock)

    for _ in range(10):
        assert limiter.allow("api-key-1").allowed is True
    assert limiter.allow("api-key-1").allowed is False

    # 15 seconds into next window: elapsed=10s, prev_weight=50/60 -> est=8.333
    clock.advance(15.0)
    d1 = limiter.allow("api-key-1")
    assert d1.allowed is True
    assert d1.estimated_count == pytest.approx(10 * (50.0 / 60.0) + 1.0)

    # Second request pushes est past 10 -> rejected
    d2 = limiter.allow("api-key-1")
    assert d2.allowed is False
    assert d2.retry_after_seconds > 0.0


def test_exact_retry_after_and_recovery() -> None:
    clock = FakeClock(0.0)
    limiter = SlidingWindowCounterLimiter(limit=2, window_seconds=10.0, clock=clock)

    assert limiter.allow("k").allowed is True
    assert limiter.allow("k").allowed is True

    clock.now = 1.0
    rejected = limiter.allow("k")
    assert rejected.allowed is False
    assert rejected.retry_after_seconds == pytest.approx(14.0)

    clock.advance(14.0)  # t = 15.0 -> prev_weight=0.5, est=1.0 -> +1 <= 2
    assert limiter.allow("k").allowed is True


def test_stale_key_pruning_and_multi_window_gap() -> None:
    clock = FakeClock(0.0)
    limiter = SlidingWindowCounterLimiter(limit=4, window_seconds=10.0, clock=clock)

    assert limiter.allow("ephemeral-a").allowed is True
    assert limiter.allow("ephemeral-b").allowed is True
    assert limiter.active_keys() == 2

    clock.now = 15.0  # 1 window later: not stale yet
    assert limiter.prune_stale() == 0
    assert limiter.active_keys() == 2

    assert limiter.allow("ephemeral-b").allowed is True

    clock.now = 22.0  # ephemeral-a last seen in window 0 (2 windows ago), ephemeral-b in window 1
    assert limiter.prune_stale() == 1
    assert limiter.active_keys() == 1

    clock.now = 50.0
    assert limiter.prune_stale() == 1
    assert limiter.active_keys() == 0
