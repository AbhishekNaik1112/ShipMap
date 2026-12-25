# SQL Expense Ledger with Schema Migrations

Build an auditable relational expense ledger backed by SQLite using integer minor-unit currency, forward-only schema migrations, atomic transactions, and query-plan-verified indexes.

## What You Will Build

1. **Normalized Ledger Schema (`01-normalized-ledger-schema`)**: Foreign-key-enforced `accounts`, `categories`, and `entries` tables using `amount_cents` integers and SQL `CHECK` constraints.
2. **Forward Migration Runner (`02-forward-migration-runner`)**: Ordered SQL migration runner recording SHA-256 checksums in `schema_migrations` inside atomic transactions.
3. **Indexed Ledger Queries (`03-indexed-ledger-queries`)**: Composite B-tree indexes, atomic account-to-account transfers, and automated `EXPLAIN QUERY PLAN` assertions eliminating full table scans.

## Why It Matters

Floating-point balances, untracked ad-hoc `ALTER TABLE` scripts, and missing indexes silently break production backends. These three exercises establish sound relational habits before you move to PostgreSQL, `pgvector`, or multi-service APIs.
