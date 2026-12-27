# In-Memory Key-Value Cache & TTL Store

Build a clean, deterministic in-memory cache library in Python with time-based expiration, bounded capacity eviction, hit/miss telemetry, and atomic snapshot persistence.

## What You Will Build

1. **Monotonic TTL Key-Value Store (`01-ttl-expiry-kv-store`)**: Store values with per-key or default Time-to-Live (TTL) deadlines driven by an injected monotonic clock and lazy read-time expiration.
2. **Bounded LRU Eviction (`02-bounded-lru-eviction`)**: Enforce strict maximum entry capacity in O(1) time using `collections.OrderedDict`, reclaiming expired slots before evicting live entries.
3. **Cache Telemetry & Atomic Snapshot Persistence (`03-cache-stats-snapshot-flush`)**: Track hits, misses, expirations, and evictions, compute safe hit ratios, and serialize live entries with remaining TTL via `os.replace`.

## Why It Matters

Caching sits at the front line of backend services, rate limiters, and developer CLIs. Mastering monotonic clocks, O(1) eviction order, and telemetry counters prepares you directly for the rate limiter and circuit breaker project next in Track 01.
