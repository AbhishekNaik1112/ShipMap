# Sliding Window Counter with Stale-Key Pruning

Implement an O(1)-per-key `SlidingWindowCounterLimiter` that smooths window-boundary bursts and evicts stale keys on demand.

## Expected Behavior

- `SlidingWindowCounterLimiter(limit, window_seconds, clock=time.monotonic)`:
  - Validates `limit >= 1` (`int`) and `window_seconds > 0` (`float`), raising `ValueError` otherwise.
- `allow(key: str) -> SlidingWindowDecision`:
  - Validates non-empty `key`.
  - Computes `window_index = math.floor(now / window_seconds)` and `elapsed = now - window_index * window_seconds`.
  - Previous window overlap weight: `prev_weight = (window_seconds - elapsed) / window_seconds`.
  - Rolls state forward:
    - Same `window_index`: keep `prev_count` and `curr_count`.
    - `window_index == state.window_index + 1`: `prev_count = state.curr_count`, `curr_count = 0`.
    - `window_index - state.window_index >= 2` (or unseen key): `prev_count = 0`, `curr_count = 0`.
  - Computes `estimated = prev_count * prev_weight + curr_count`.
  - Admits request iff `estimated + 1.0 <= limit`; if admitted, increments `curr_count` by 1 and returns `SlidingWindowDecision(allowed=True, estimated_count=estimated + 1.0, remaining=max(0.0, limit - (estimated + 1.0)), retry_after_seconds=0.0)`.
  - If rejected (`estimated + 1.0 > limit`), does not increment `curr_count` and computes exact `retry_after_seconds`:
    - When `prev_count > 0` and `curr_count + 1 <= limit`: `max(0.0, (prev_weight - (limit - 1 - curr_count) / prev_count) * window_seconds)`.
    - Otherwise (`curr_count + 1 > limit`): `(window_end - now) + max(0.0, (1.0 - (limit - 1) / curr_count) * window_seconds)` where `window_end = (window_index + 1) * window_seconds`.
- `prune_stale() -> int`:
  - Removes all keys whose `current_window_index <= floor(clock() / window_seconds) - 2` and returns how many keys were removed.
- `active_keys() -> int`: returns number of tracked keys currently in memory.
