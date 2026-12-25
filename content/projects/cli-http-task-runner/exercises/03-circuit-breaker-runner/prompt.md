# Three-State Circuit Breaker & Task Dispatch

Implement a deterministic 3-state circuit breaker (`closed`, `open`, `half_open`) protecting upstream HTTP dispatch calls.

## Expected Behavior

- Starts in `closed` state with `failure_count = 0`.
- When `closed`, consecutive upstream errors (`TimeoutError`, `ConnectionError`, or HTTP `>= 500`) increment `failure_count`; reaching `failure_threshold` trips state to `open` and records `opened_at = clock()`. Successful calls (`< 500`) reset `failure_count` to `0`.
- While `open`, calls raise `CircuitOpenError` without invoking the wrapped function until `clock() - opened_at >= cooldown_seconds`, at which point the next call enters `half_open`.
- In `half_open`, a successful call resets state to `closed` (`failure_count = 0`); any infrastructure error immediately re-trips `open` with refreshed `opened_at = clock()`.
