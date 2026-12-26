"""Contract tests for AIMD adaptive concurrency limiter and circuit breaker."""

from __future__ import annotations

from concurrency_breaker import AdaptiveConcurrencyBreaker


class FakeClock:
    def __init__(self, initial: float = 0.0) -> None:
        self.now = initial

    def __call__(self) -> float:
        return self.now

    def advance(self, seconds: float) -> None:
        self.now += seconds


def test_aimd_increase_decrease_and_in_flight_cap() -> None:
    clock = FakeClock(10.0)
    breaker = AdaptiveConcurrencyBreaker(
        min_limit=2,
        max_limit=6,
        initial_limit=3,
        target_rtt_ms=50.0,
        backoff_factor=0.5,
        clock=clock,
    )

    l1 = breaker.acquire()
    l2 = breaker.acquire()
    l3 = breaker.acquire()
    assert l1 is not None and l2 is not None and l3 is not None
    assert breaker.acquire() is None  # in_flight == 3 == limit

    breaker.release(l1, "success", rtt_ms=20.0)
    assert breaker.snapshot().limit == 4
    breaker.release(l1, "success", rtt_ms=20.0)  # idempotent release
    assert breaker.snapshot().in_flight == 2

    # Slow response shrinks limit multiplicatively: 4 * 0.5 = 2
    breaker.release(l2, "success", rtt_ms=150.0)
    assert breaker.snapshot().limit == 2
    breaker.release(l3, "success", rtt_ms=150.0)  # clamped at min_limit=2
    assert breaker.snapshot().limit == 2


def test_breaker_ignores_client_errors_and_recovers_via_half_open() -> None:
    clock = FakeClock(0.0)
    breaker = AdaptiveConcurrencyBreaker(
        min_limit=2,
        max_limit=10,
        initial_limit=4,
        failure_threshold=2,
        cooldown_seconds=5.0,
        half_open_max_probes=2,
        clock=clock,
    )

    # 4xx client errors must not trip breaker or drop limit
    for _ in range(5):
        lease = breaker.acquire()
        assert lease is not None
        breaker.release(lease, "client_error", rtt_ms=10.0)
    assert breaker.snapshot().state == "closed"
    assert breaker.snapshot().consecutive_failures == 0
    assert breaker.snapshot().limit == 4

    # Two transient errors trip open
    for _ in range(2):
        lease = breaker.acquire()
        assert lease is not None
        breaker.release(lease, "transient_error", rtt_ms=500.0)
    assert breaker.snapshot().state == "open"
    assert breaker.acquire() is None

    # After cooldown -> half_open admits max 2 probes
    clock.advance(5.0)
    p1 = breaker.acquire()
    p2 = breaker.acquire()
    assert p1 is not None and p2 is not None
    assert breaker.acquire() is None
    assert breaker.snapshot().state == "half_open"

    # Transient failure in half_open reopens immediately
    breaker.release(p1, "transient_error", rtt_ms=200.0)
    assert breaker.snapshot().state == "open"
    breaker.release(p2, "success", rtt_ms=10.0)  # stale probe from previous half_open

    # Wait another cooldown and pass both probes -> closed
    clock.advance(5.0)
    q1 = breaker.acquire()
    q2 = breaker.acquire()
    assert q1 is not None and q2 is not None
    breaker.release(q1, "success", rtt_ms=20.0)
    assert breaker.snapshot().state == "half_open"
    breaker.release(q2, "success", rtt_ms=20.0)
    assert breaker.snapshot().state == "closed"
    assert breaker.snapshot().consecutive_failures == 0
