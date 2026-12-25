# CLI Task Runner & Resilient HTTP Client

Build a dependable command-line task runner that persists local work items safely and dispatches HTTP webhook tasks across flaky networks without losing state or hammering degraded upstreams.

## What You Will Build

1. **Atomic JSON Task Store (`01-atomic-task-store`)**: Crash-safe local persistence using same-directory temporary files and `os.replace`, strict state transitions (`pending`, `in_progress`, `done`, `failed`), and clean stdout/stderr CLI contracts.
2. **Resilient HTTP Client (`02-resilient-http-client`)**: Transport-injected retry loop implementing RFC 9110 idempotency rules, `Retry-After` floor delays, and full-jitter exponential backoff.
3. **Three-State Circuit Breaker Runner (`03-circuit-breaker-runner`)**: Closed/Open/Half-Open failure isolation using an injected monotonic clock so unit tests run instantaneously and deterministically.

## Why It Matters

Every backend service, CLI utility, and AI workflow orchestration tool eventually faces partial writes, transient 503 responses, and cascading upstream stalls. Mastering atomic local state, jittered retries, and circuit breaking gives you reusable building blocks across every track in ShipMap.
