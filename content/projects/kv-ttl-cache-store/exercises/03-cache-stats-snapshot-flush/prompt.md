# Cache Hit/Miss Telemetry & Atomic Snapshot Persistence

Implement `InstrumentedCache` in `starter/cache_telemetry.py` adding hit/miss/eviction counters and crash-safe JSON snapshot export/reload on top of bounded LRU + TTL storage.

## Expected Behavior

- `InstrumentedCache(capacity, default_ttl, clock=time.monotonic)` validates `capacity >= 1` and `default_ttl > 0`.
- `get(key, default=None)`:
  - If missing: increments `misses` by 1, returns `default`.
  - If expired (`now >= expires_at`): deletes entry, increments `misses` by 1 and `expirations` by 1, returns `default`.
  - If fresh: promotes to MRU, increments `hits` by 1, returns value.
- `set(key, value, ttl=None)`:
  - Validates `ttl > 0` if provided.
  - Purges expired entries first (incrementing `expirations` for each purged key).
  - If `key` is new and cache is at capacity, evicts the LRU live entry and increments `evictions` by 1.
- `stats()` returns `{"hits": int, "misses": int, "expirations": int, "evictions": int, "size": int, "hit_ratio": float}` where `hit_ratio` is `round(hits / (hits + misses), 4)` or `0.0` when no lookups have occurred.
- `export_snapshot(path)`: filters to live entries (`remaining_ttl = expires_at - now > 0`), writes `{"schema_version": 1, "entries": [{"key": k, "value": v, "remaining_ttl": rem}, ...]}` atomically via `tempfile.mkstemp(dir=path.parent)` + `os.replace`, cleaning up the temp file on any error, and returns the exported entry count.
- `load_snapshot(path)`: returns `0` if `path` does not exist; otherwise parses entries, skips any with `remaining_ttl <= 0`, inserts live entries (respecting capacity), and returns the number of loaded entries.
