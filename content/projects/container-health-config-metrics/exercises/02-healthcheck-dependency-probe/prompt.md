# Liveness vs. Readiness Dependency Probe Aggregator

Implement separate liveness and readiness probe evaluators so container orchestrators restart wedged processes without killing healthy pods during transient dependency outages.

## Expected Behavior

- `evaluate_liveness(process_alive, event_loop_lag_ms, max_lag_ms=500.0)`:
  - Raise `ValueError` if `event_loop_lag_ms < 0` or `max_lag_ms <= 0`.
  - Return `(200, {"status": "alive", "lag_ms": event_loop_lag_ms})` if `process_alive` is `True` and `event_loop_lag_ms <= max_lag_ms`.
  - Otherwise return `(503, {"status": "unhealthy", "lag_ms": event_loop_lag_ms})`.
- `evaluate_readiness(dependencies)` accepts `dict[str, dict[str, Any]]` where each dependency entry has `{"healthy": bool, "critical": bool, "latency_ms": float}`:
  - Raise `ValueError` if `dependencies` is empty or any entry has `latency_ms < 0`.
  - Partition unhealthy dependencies into `failing_critical` (sorted names where `critical` is `True` and `healthy` is `False`) and `failing_optional` (sorted names where `critical` is `False` and `healthy` is `False`).
  - If `failing_critical` is non-empty: HTTP `503`, `status = "not_ready"`, `ready = False`.
  - Else if `failing_optional` is non-empty: HTTP `200`, `status = "degraded"`, `ready = True`.
  - Else: HTTP `200`, `status = "ready"`, `ready = True`.
  - Return `(http_status, {"status": status, "ready": ready, "failing_critical": failing_critical, "failing_optional": failing_optional, "checks": dependencies})`.
