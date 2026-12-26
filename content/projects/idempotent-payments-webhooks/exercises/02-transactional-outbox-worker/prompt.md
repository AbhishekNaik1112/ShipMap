# Transactional Outbox & Exponential-Backoff Relay Worker

Implement atomic domain + outbox persistence and a deterministic relay worker with exponential backoff and dead-letter handling.

## Expected Behavior

- `create_payment_with_outbox(conn, payment_id, amount_cents, currency, event_type, payload, now)`:
  - Inside one `BEGIN IMMEDIATE` transaction, inserts into `payments` and inserts a `pending` row into `outbox_events` with `next_attempt_at = now`, `created_at = now`, `attempts = 0`.
  - If either insert fails (for instance via a database constraint or trigger error), rolls back the entire transaction so neither table is modified.
  - Returns the inserted `outbox_events.id`.
- `OutboxRelay(conn, dispatcher, max_attempts=3, base_backoff_seconds=2.0, clock=time.monotonic)`:
  - `run_once(batch_size: int = 10) -> RelayRunStats`:
    - Inside `BEGIN IMMEDIATE`, selects up to `batch_size` rows where `status = 'pending'` and `next_attempt_at <= now` ordered by `created_at ASC, id ASC`, and updates them to `status = 'processing'`, then commits.
    - For each claimed `OutboxEvent`, invokes `dispatcher(event)`:
      - If `dispatcher` returns normally (without raising and not returning `False`): marks row `status = 'delivered'`, `last_error = None` (`delivered += 1`).
      - If `dispatcher` raises an exception or returns `False`: increments `attempts` by 1, records `last_error`:
        - If `new_attempts >= max_attempts`: marks `status = 'dead_letter'` (`dead_lettered += 1`).
        - Otherwise: marks `status = 'pending'` and sets `next_attempt_at = now + base_backoff_seconds * (2 ** (new_attempts - 1))` (`retried += 1`).
    - Returns `RelayRunStats(claimed, delivered, retried, dead_lettered)`.
