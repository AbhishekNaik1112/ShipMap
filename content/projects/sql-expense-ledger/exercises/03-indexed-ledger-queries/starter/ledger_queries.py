"""Indexed ledger queries and atomic account transfers."""

from __future__ import annotations

import sqlite3
from typing import Any


class InsufficientFundsError(ValueError):
    """Raised when source account lacks funds for an atomic transfer."""


def create_ledger_indexes(conn: sqlite3.Connection) -> None:
    """Create composite covering index on entries(account_id, occurred_at, entry_type, amount_cents)."""
    raise NotImplementedError("Implement create_ledger_indexes")


def explain_query_plan(
    conn: sqlite3.Connection, sql: str, params: tuple[Any, ...] = ()
) -> list[str]:
    """Return EXPLAIN QUERY PLAN detail lines for a given SQL query."""
    raise NotImplementedError("Implement explain_query_plan")


def query_account_range(
    conn: sqlite3.Connection,
    account_id: int,
    start_date: str,
    end_date: str,
) -> list[dict[str, Any]]:
    """Fetch entries for an account within [start_date, end_date] ordered by occurred_at."""
    raise NotImplementedError("Implement query_account_range")


def transfer_funds(
    conn: sqlite3.Connection,
    *,
    from_account_id: int,
    to_account_id: int,
    category_id: int,
    amount_cents: int,
    occurred_at: str,
) -> tuple[int, int]:
    """Atomically debit from_account_id and credit to_account_id inside BEGIN IMMEDIATE."""
    raise NotImplementedError("Implement transfer_funds")
