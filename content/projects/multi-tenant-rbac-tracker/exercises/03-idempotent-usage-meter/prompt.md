# Atomic Idempotent Usage Metering & Quota Ledger (Python)

Implement a SQLite-backed usage metering ledger with idempotent retry deduplication and atomic quota enforcement.

## Expected Behavior

- `UsageMeterLedger(db_path)` opens a `sqlite3.Connection` (`PRAGMA foreign_keys = ON;`, `isolation_level=None` for explicit `BEGIN IMMEDIATE` transactions) and creates:
  - `tenant_quotas(tenant_id TEXT PRIMARY KEY, quota_limit INTEGER NOT NULL CHECK(quota_limit >= 0), used_units INTEGER NOT NULL DEFAULT 0 CHECK(used_units >= 0))`
  - `usage_events(tenant_id TEXT NOT NULL, idempotency_key TEXT NOT NULL, metric TEXT NOT NULL, units INTEGER NOT NULL CHECK(units > 0), payload_hash TEXT NOT NULL, PRIMARY KEY (tenant_id, idempotency_key))`
- `set_quota(tenant_id, quota_limit)` creates or updates a tenant's `quota_limit` (preserving `used_units`).
- `record_usage(tenant_id=..., idempotency_key=..., metric=..., units=...) -> UsageChargeResult`:
  - Validates `units > 0` and non-blank `tenant_id`, `idempotency_key`, `metric` (`ValueError` otherwise).
  - Inside `BEGIN IMMEDIATE`:
    - Computes `payload_hash = sha256(f"{metric}:{units}")`.
    - If `(tenant_id, idempotency_key)` exists with matching `payload_hash`, returns `UsageChargeResult(status="ok", ..., deduplicated=True)` without incrementing `used_units`.
    - If it exists with a different `payload_hash`, rolls back and raises `IdempotencyConflictError`.
    - Checks `tenant_quotas`; if missing or `used_units + units > quota_limit`, rolls back and raises `QuotaExceededError`.
    - Inserts into `usage_events`, increments `used_units += units`, commits, and returns `UsageChargeResult(..., deduplicated=False)`.
- `get_balance(tenant_id)` returns `(used_units, quota_limit)` (raises `KeyError` if tenant does not exist).
