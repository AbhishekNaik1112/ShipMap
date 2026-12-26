"""Contract tests for deterministic per-key token bucket rate limiter."""

from __future__ import annotations

import pytest

from token_bucket import RateLimitDecision, TokenBucketLimiter


class FakeClock:
    def __init__(self, initial: float = 100.0) -> None:
        self.now = initial

    def __call__(self) -> float:
        return self.now

    def advance(self, seconds: float) -> None:
        self.now += seconds


def test_burst_refill_and_retry_after() -> None:
    clock = FakeClock(10.0)
    limiter = TokenBucketLimiter(capacity=5, refill_rate=2.0, clock=clock)

    for expected_rem in (4.0, 3.0, 2.0, 1.0, 0.0):
        decision = limiter.allow("tenant-a")
        assert isinstance(decision, RateLimitDecision)
        assert decision.allowed is True
        assert decision.remaining == pytest.approx(expected_rem)
        assert decision.retry_after_seconds == pytest.approx(0.0)

    rejected = limiter.allow("tenant-a")
    assert rejected.allowed is False
    assert rejected.remaining == pytest.approx(0.0)
    assert rejected.retry_after_seconds == pytest.approx(0.5)

    clock.advance(0.25)
    still_short = limiter.allow("tenant-a")
    assert still_short.allowed is False
    assert still_short.remaining == pytest.approx(0.5)
    assert still_short.retry_after_seconds == pytest.approx(0.25)

    clock.advance(0.25)
    recovered = limiter.allow("tenant-a")
    assert recovered.allowed is True
    assert recovered.remaining == pytest.approx(0.0)


def test_capacity_cap_and_per_key_isolation() -> None:
    clock = FakeClock(0.0)
    limiter = TokenBucketLimiter(capacity=3, refill_rate=10.0, clock=clock)

    assert limiter.allow("key-1", cost=2).allowed is True
    assert limiter.allow("key-2", cost=3).allowed is True

    clock.advance(60.0)
    assert limiter.peek("key-1") == pytest.approx(3.0)
    assert limiter.peek("unseen") == pytest.approx(3.0)
    assert limiter.allow("key-1", cost=3).allowed is True


def test_oversized_cost_and_validation() -> None:
    clock = FakeClock(0.0)
    limiter = TokenBucketLimiter(capacity=4, refill_rate=1.0, clock=clock)

    oversized = limiter.allow("key-1", cost=5)
    assert oversized.allowed is False
    assert oversized.remaining == pytest.approx(4.0)
    assert oversized.retry_after_seconds == float("inf")
    assert limiter.peek("key-1") == pytest.approx(4.0)

    with pytest.raises(ValueError):
        TokenBucketLimiter(capacity=0, refill_rate=1.0)
    with pytest.raises(ValueError):
        limiter.allow("", cost=1)
    with pytest.raises(ValueError):
        limiter.allow("key-1", cost=0)
