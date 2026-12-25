"""Normalized SQLite expense ledger schema helpers."""

from __future__ import annotations

import sqlite3
from pathlib import Path

SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS accounts (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    currency TEXT NOT NULL CHECK(length(currency) = 3)
);

CREATE TABLE IF NOT EXISTS categories (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL UNIQUE
);

CREATE TABLE IF NOT EXISTS entries (
    id INTEGER PRIMARY KEY,
    account_id INTEGER NOT NULL REFERENCES accounts(id),
    category_id INTEGER NOT NULL REFERENCES categories(id),
    entry_type TEXT NOT NULL CHECK(entry_type IN ('debit', 'credit')),
    amount_cents INTEGER NOT NULL CHECK(amount_cents > 0),
    occurred_at TEXT NOT NULL,
    note TEXT NOT NULL DEFAULT ''
);
"""


def open_connection(db_path: str | Path) -> sqlite3.Connection:
    """Open SQLite connection with foreign_keys enforced and Row factory enabled."""
    raise NotImplementedError("Implement open_connection with PRAGMA foreign_keys = ON")


def init_schema(conn: sqlite3.Connection) -> None:
    """Execute DDL statements to create normalized ledger tables."""
    raise NotImplementedError("Implement init_schema")


def record_entry(
    conn: sqlite3.Connection,
    *,
    account_id: int,
    category_id: int,
    entry_type: str,
    amount_cents: int,
    occurred_at: str,
    note: str = "",
) -> int:
    """Insert a single minor-unit entry using parameterized SQL and return its row id."""
    raise NotImplementedError("Implement record_entry")
