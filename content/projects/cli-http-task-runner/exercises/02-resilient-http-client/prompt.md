# Resilient HTTP Client with Full Jitter & Idempotency

Build a deterministic retry wrapper over an HTTP transport callable that enforces RFC 9110 idempotency rules and full-jitter exponential backoff.

## Expected Behavior

- Retry only on transient statuses `{429, 502, 503, 504}` or `TimeoutError` / `ConnectionError`.
- Never retry `POST` unless an `Idempotency-Key` header (case-insensitive) is present. `GET`, `PUT`, and `DELETE` are idempotent by default.
- Compute base ceiling `cap = min(max_delay, base_delay * (2 ** attempt))` and sample jittered wait `random_fn() * cap`. If the response carries a positive numeric `Retry-After` header, wait `max(jittered_wait, retry_after)` (clamped by `max_delay`).
- Stop when attempts reach `max_attempts` or when returning a non-retryable response.
