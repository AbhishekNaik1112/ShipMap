# Composite Indexes, Atomic Transfers & EXPLAIN Audits

Add composite B-tree indexing for ledger reporting and implement an atomic account-to-account transfer function verified via `EXPLAIN QUERY PLAN`.

## Expected Behavior

- `create_ledger_indexes(conn)` creates a covering composite index on `entries(account_id, occurred_at, entry_type, amount_cents)`.
- `query_account_range(conn, account_id, start_date, end_date)` returns ordered entries for that account within `[start_date, end_date]` and executes without a full table scan.
- `explain_query_plan(conn, sql, params)` returns query-plan detail strings from `EXPLAIN QUERY PLAN`.
- `transfer_funds(conn, from_account_id, to_account_id, category_id, amount_cents, occurred_at)` computes the source account's net balance (`credits - debits`) inside `BEGIN IMMEDIATE`, raises `InsufficientFundsError` (and rolls back) if `balance < amount_cents`, and otherwise writes matching debit + credit rows atomically.
