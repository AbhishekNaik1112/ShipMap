"""Tests for composite B-tree index usage and atomic transfers."""

from __future__ import annotations

import sqlite3

import pytest

from ledger_queries import (
    InsufficientFundsError,
    create_ledger_indexes,
    explain_query_plan,
    query_account_range,
    transfer_funds,
)


def _setup_db() -> sqlite3.Connection:
    conn = sqlite3.connect(":memory:")
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    conn.executescript(
        """
        CREATE TABLE accounts (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE);
        CREATE TABLE categories (id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE);
        CREATE TABLE entries (
            id INTEGER PRIMARY KEY,
            account_id INTEGER NOT NULL REFERENCES accounts(id),
            category_id INTEGER NOT NULL REFERENCES categories(id),
            entry_type TEXT NOT NULL CHECK(entry_type IN ('debit', 'credit')),
            amount_cents INTEGER NOT NULL CHECK(amount_cents > 0),
            occurred_at TEXT NOT NULL
        );
        INSERT INTO accounts (id, name) VALUES (1, 'Checking'), (2, 'Savings');
        INSERT INTO categories (id, name) VALUES (1, 'Transfer');
        INSERT INTO entries (account_id, category_id, entry_type, amount_cents, occurred_at)
        VALUES (1, 1, 'credit', 10000, '2026-03-01');
        """
    )
    create_ledger_indexes(conn)
    return conn


def test_query_plan_uses_composite_index_not_table_scan() -> None:
    conn = _setup_db()
    plan = explain_query_plan(
        conn,
        """
        SELECT entry_type, amount_cents, occurred_at
        FROM entries
        WHERE account_id = ? AND occurred_at BETWEEN ? AND ?
        ORDER BY occurred_at
        """,
        (1, "2026-03-01", "2026-03-31"),
    )
    joined = " ".join(plan).upper()
    assert "USING COVERING INDEX" in joined or "USING INDEX" in joined
    assert "SCAN ENTRIES" not in joined


def test_atomic_transfer_commits_and_blocks_overdraft() -> None:
    conn = _setup_db()
    debit_id, credit_id = transfer_funds(
        conn,
        from_account_id=1,
        to_account_id=2,
        category_id=1,
        amount_cents=4000,
        occurred_at="2026-03-05",
    )
    assert debit_id > 0 and credit_id > 0

    with pytest.raises(InsufficientFundsError):
        transfer_funds(
            conn,
            from_account_id=1,
            to_account_id=2,
            category_id=1,
            amount_cents=9000,
            occurred_at="2026-03-06",
        )

    rows = query_account_range(conn, 1, "2026-03-01", "2026-03-31")
    assert len(rows) == 2
