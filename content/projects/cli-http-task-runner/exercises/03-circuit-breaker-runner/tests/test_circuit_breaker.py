"""Unit tests for three-state circuit breaker."""

from __future__ import annotations

import pytest

from circuit_breaker import BreakerState, CircuitBreaker, CircuitOpenError


class FakeClock:
    def __init__(self, start: float = 100.0) -> None:
        self.now = start

    def __call__(self) -> float:
        return self.now

    def advance(self, seconds: float) -> None:
        self.now += seconds


def test_breaker_trips_open_cools_down_and_recovers() -> None:
    clock = FakeClock()
    cb = CircuitBreaker(failure_threshold=2, cooldown_seconds=5.0, clock=clock)

    def fail_upstream() -> int:
        raise TimeoutError("upstream timeout")

    for _ in range(2):
        with pytest.raises(TimeoutError):
            cb.call(fail_upstream)

    assert cb.state == BreakerState.OPEN
    with pytest.raises(CircuitOpenError):
        cb.call(lambda: 1)

    clock.advance(5.0)
    assert cb.state == BreakerState.HALF_OPEN
    assert cb.call(lambda: 42) == 42
    assert cb.state == BreakerState.CLOSED


def test_half_open_failure_reopens_immediately() -> None:
    clock = FakeClock()
    cb = CircuitBreaker(failure_threshold=2, cooldown_seconds=5.0, clock=clock)

    for _ in range(2):
        with pytest.raises(ConnectionError):
            cb.call(lambda: (_ for _ in ()).throw(ConnectionError("down")))

    clock.advance(5.0)
    assert cb.state == BreakerState.HALF_OPEN

    with pytest.raises(ConnectionError):
        cb.call(lambda: (_ for _ in ()).throw(ConnectionError("still down")))

    assert cb.state == BreakerState.OPEN
    with pytest.raises(CircuitOpenError):
        cb.call(lambda: 1)
