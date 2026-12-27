# Bounded Capacity & O(1) LRU Eviction

Implement `BoundedLRUTTLCache` in `starter/lru_ttl_cache.py` combining strict maximum capacity LRU eviction with monotonic TTL expiration.

## Expected Behavior

- `BoundedLRUTTLCache(capacity, default_ttl, clock=time.monotonic)` raises `ValueError` if `capacity < 1` or `default_ttl <= 0`.
- `get(key, default=None)` removes and returns `default` if the entry is expired (`now >= expires_at`); otherwise promotes `key` to most-recently-used (`move_to_end`) and returns its value.
- `set(key, value, ttl=None)`:
  - Validates explicit `ttl > 0` (else `ValueError`).
  - Purges expired entries first.
  - If `key` already exists, updates its value and deadline, moves it to most-recently-used, and returns `None`.
  - Otherwise, if `len(entries) >= capacity`, evicts the least-recently-used live key via `popitem(last=False)`, inserts the new key, and returns the evicted key name.
  - Returns `None` if no live key had to be evicted.
- `keys()` purges expired entries and returns live keys ordered from least-recently-used to most-recently-used.
- `__len__()` returns the count of live (unexpired) keys.
