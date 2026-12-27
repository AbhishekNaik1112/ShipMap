# Hermetic Fixture Factory & LIFO Teardown Scope

Implement a hermetic test fixture factory and deterministic clock that isolate test records, identifiers, and cleanup lifecycles across tests.

## Expected Behavior

- `HermeticClock(start_ms=1_700_000_000_000)`:
  - `now_ms()` returns the current virtual epoch millisecond timestamp.
  - `advance(delta_ms)` raises `ValueError` if `delta_ms < 0` and otherwise increments and returns the new timestamp.
- `HermeticFixtureScope(prefix="test", start_ms=1_700_000_000_000)`:
  - Raises `ValueError` if `prefix` is blank.
  - Exposes `self.clock = HermeticClock(start_ms)`.
  - `next_id(kind)` raises `ValueError` if `kind` is blank and returns deterministic sequential IDs per `kind`: `f"{prefix}-{kind}-{n}"` starting at `1`.
  - `build_record(defaults, **overrides)` returns a fresh deep-copied dict merging `copy.deepcopy(defaults)` with `copy.deepcopy(overrides)`.
  - `register_cleanup(callback)` queues a zero-arg cleanup callable.
  - `teardown()` runs all registered callbacks in LIFO (reverse registration) order and clears the cleanup queue. Every callback must run even if one raises; if any callback raised, raise `RuntimeError` summarizing the errors after all callbacks complete; otherwise return the count of executed cleanups.
