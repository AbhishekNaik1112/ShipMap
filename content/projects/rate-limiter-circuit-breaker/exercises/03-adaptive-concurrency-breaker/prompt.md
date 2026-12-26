# AIMD Adaptive Concurrency Limiter & Circuit Breaker

Combine an AIMD (Additive Increase / Multiplicative Decrease) concurrency limiter with a three-state Circuit Breaker (`closed`, `open`, `half_open`) using an injected monotonic clock.

## Expected Behavior

- `Outcome = Literal["success", "transient_error", "client_error"]`.
- `AdaptiveConcurrencyBreaker(min_limit=2, max_limit=32, initial_limit=8, target_rtt_ms=100.0, backoff_factor=0.5, failure_threshold=3, cooldown_seconds=10.0, half_open_max_probes=2, clock=time.monotonic)`:
  - Validates parameters (`1 <= min_limit <= initial_limit <= max_limit`, `0 < backoff_factor < 1`, `target_rtt_ms > 0`, `failure_threshold >= 1`, `cooldown_seconds > 0`, `half_open_max_probes >= 1`).
- `acquire() -> ConcurrencyLease | None`:
  - First evaluates circuit breaker transitions:
    - If `open` and `clock() - opened_at >= cooldown_seconds`, transition to `half_open` with `half_open_in_flight = 0` and `half_open_successes = 0`.
    - If still `open`: return `None` (rejected).
    - If `half_open`: admit only if `half_open_in_flight < half_open_max_probes` (and `in_flight < current_limit`); increment `half_open_in_flight` and `in_flight` and return a `ConcurrencyLease`.
    - If `closed`: admit if `in_flight < current_limit`; increment `in_flight` and return a `ConcurrencyLease`.
- `release(lease: ConcurrencyLease, outcome: Outcome, rtt_ms: float) -> None`:
  - Idempotent per lease (calling `release` twice on the same lease is a no-op).
  - Always decrements `in_flight` (and `half_open_in_flight` if leased during `half_open`).
  - AIMD update:
    - On `"success"` with `rtt_ms <= target_rtt_ms`: increase fractional internal `_limit` by `+1.0`, clamped to `max_limit`.
    - On `"success"` with `rtt_ms > target_rtt_ms` OR on `"transient_error"`: multiply `_limit` by `backoff_factor`, clamped to `[min_limit, max_limit]`.
    - On `"client_error"` (e.g., HTTP 404/422): do not adjust `_limit` and do not increment failure count.
  - Circuit breaker update:
    - If `closed`: `"transient_error"` increments `consecutive_failures`; if `>= failure_threshold`, transition to `open` (`opened_at = clock()`). `"success"` resets `consecutive_failures = 0`.
    - If `half_open`: `"transient_error"` immediately transitions back to `open` (`opened_at = clock()`). `"success"` increments `half_open_successes`; once `half_open_successes >= half_open_max_probes`, transition to `closed` (`consecutive_failures = 0`).
    - Stale leases from an earlier `half_open` attempt must still decrement `in_flight` on release without corrupting the current state or a later `half_open` cycle.
- Expose `snapshot() -> BreakerSnapshot` with `state`, `limit` (`int(self._limit)`), `in_flight`, `consecutive_failures`.
