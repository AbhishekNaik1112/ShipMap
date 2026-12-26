# ACID Idempotency Key Ledger & Payload Fingerprinting

Implement a SQLite-backed idempotency key ledger that guarantees at-most-once payment execution across retries while catching payload mismatches and concurrent duplicates.

## Expected Behavior

- `init_ledger_schema(conn)`: creates `payments` and `idempotency_keys` tables (idempotent `CREATE TABLE IF NOT EXISTS`).
- `canonical_fingerprint(payload: dict[str, Any]) -> str`: returns hex SHA-256 of `json.dumps(payload, sort_keys=True, separators=(",", ":"))`.
- `process_payment(conn, idempotency_key, payload, handler, ttl_seconds=3600.0, clock=time.time) -> PaymentResult`:
  - Reject empty `idempotency_key` with `ValueError`.
  - In a `BEGIN IMMEDIATE` transaction:
    - Look up `idempotency_key` in `idempotency_keys`.
    - If a row exists and `expires_at > now`:
      - If `request_hash != fingerprint`: raise `IdempotencyConflictError`.
      - If `status == "in_progress"`: raise `IdempotencyInProgressError`.
      - If `status == "completed"`: return `PaymentResult(replayed=True, payment_id=..., status_code=..., body=...)`.
    - Otherwise insert or replace the row with `status="in_progress"`, `request_hash=fingerprint`, `expires_at=now + ttl_seconds` and commit.
  - Call `handler(payload)` (which returns `(payment_id, status_code, response_body_dict)`):
    - On success: in a `BEGIN IMMEDIATE` transaction, insert into `payments(id, amount_cents, currency, created_at)` and update `idempotency_keys` to `status="completed"` with stored `payment_id`, `response_status`, `response_body`, then commit and return `PaymentResult(replayed=False, ...)`.
    - On exception from `handler`: delete the `in_progress` row for `idempotency_key` in a transaction, commit, and re-raise the original exception.
- `purge_expired_keys(conn, now: float) -> int`: deletes rows where `expires_at <= now` and returns deleted row count.
