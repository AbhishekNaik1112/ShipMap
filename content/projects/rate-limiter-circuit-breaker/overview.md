# Rate Limiter & Circuit Breaker Library

Build a deterministic Python traffic-shaping and fault-isolation library using pure standard library primitives and injected monotonic clocks.

## What You Will Build

1. **Token Bucket Rate Limiter (`01-token-bucket-limiter`)**: Per-key lazy token refill capped at bucket capacity, burst allowance, weighted token costs, and exact `retry_after_seconds` calculation.
2. **Sliding Window Counter (`02-sliding-window-counter`)**: Hybrid weighted two-bucket rolling rate limiter eliminating boundary double-bursts in O(1) memory per key with stale-key pruning.
3. **Adaptive Concurrency & Circuit Breaker (`03-adaptive-concurrency-breaker`)**: AIMD in-flight lease controller paired with a Closed/Open/Half-Open circuit breaker that ignores 4xx client errors and isolates 5xx/timeout outages.

## Why It Matters

Production APIs and SDKs must protect shared backends from noisy neighbors and cascading overload without sacrificing test determinism or leaking memory on ephemeral client keys.
