"""Tests for normalized minor-unit ledger schema."""

from __future__ import annotations

import sqlite3
from pathlib import Path

import pytest

from ledger_schema import init_schema, open_connection, record_entry


def test_foreign_keys_and_check_constraints_enforced(tmp_path: Path) -> None:
    conn = open_connection(tmp_path / "ledger.db")
    init_schema(conn)

    cur = conn.execute("INSERT INTO accounts (name, currency) VALUES ('Checking', 'USD')")
    account_id = cur.lastrowid
    cur = conn.execute("INSERT INTO categories (name) VALUES ('Infrastructure')")
    category_id = cur.lastrowid
    conn.commit()

    assert account_id is not None and category_id is not None

    entry_id = record_entry(
        conn,
        account_id=account_id,
        category_id=category_id,
        entry_type="debit",
        amount_cents=1299,
        occurred_at="2026-03-01",
        note="Domain renewal",
    )
    assert entry_id > 0

    with pytest.raises(sqlite3.IntegrityError):
        record_entry(
            conn,
            account_id=9999,
            category_id=category_id,
            entry_type="debit",
            amount_cents=500,
            occurred_at="2026-03-01",
        )

    with pytest.raises(sqlite3.IntegrityError):
        record_entry(
            conn,
            account_id=account_id,
            category_id=category_id,
            entry_type="debit",
            amount_cents=0,
            occurred_at="2026-03-01",
        )
