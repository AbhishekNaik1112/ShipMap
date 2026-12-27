# Monotonic TTL Key-Value Store & Lazy Expiration

Implement `TTLCache` in `starter/ttl_cache.py` using an injected monotonic clock so time-based expiration is deterministic and thread-free.

## Expected Behavior

- `TTLCache(default_ttl, clock=time.monotonic)` raises `ValueError` if `default_ttl <= 0`.
- `set(key, value, ttl=None)` validates that any explicit `ttl` is `> 0` (otherwise raises `ValueError`) and stores the entry with `expires_at = clock() + effective_ttl`.
- `get(key, default=None)` returns `default` when the key is missing or when `clock() >= expires_at` (deleting the expired entry first).
- `delete(key)` removes the key if present and unexpired (returning `True`), or returns `False` if absent or already expired (still cleaning up expired state).
- `purge_expired()` removes all entries whose `expires_at <= clock()` and returns the number of removed keys.
- `__len__()` purges expired entries and returns the count of live keys.
