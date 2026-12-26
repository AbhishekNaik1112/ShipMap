# Deterministic Per-Key Token Bucket Limiter

Implement a thread-safe, clock-injected `TokenBucketLimiter` that enforces per-key burst capacity and sustained refill rates.

## Expected Behavior

- `TokenBucketLimiter(capacity, refill_rate, clock=time.monotonic)`:
  - Validates `capacity > 0` and `refill_rate > 0` (raise `ValueError` otherwise).
  - Each distinct `key` starts with `tokens = float(capacity)` at its first seen timestamp.
- `allow(key: str, cost: float = 1.0) -> RateLimitDecision`:
  - Validates `key` is non-empty and `cost > 0` (raise `ValueError` otherwise).
  - If `cost > capacity`, reject immediately (`allowed=False`, `remaining=current_tokens`, `retry_after_seconds=float("inf")`) without deducting any tokens.
  - Otherwise, compute elapsed time `max(0.0, clock() - state.last_refill_at)` and add `elapsed * refill_rate` tokens capped at `capacity`.
  - If `tokens >= cost`: deduct `cost` and return `RateLimitDecision(allowed=True, remaining=tokens, retry_after_seconds=0.0)`.
  - If `tokens < cost`: leave `tokens` unchanged and return `RateLimitDecision(allowed=False, remaining=tokens, retry_after_seconds=(cost - tokens) / refill_rate)`.
- `peek(key: str) -> float`: returns current refilled tokens (capped at `capacity`) without consuming tokens (returns `float(capacity)` for unseen keys).
