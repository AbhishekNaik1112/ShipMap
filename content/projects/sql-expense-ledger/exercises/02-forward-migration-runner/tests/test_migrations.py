"""Tests for forward-only SQLite migration runner."""

from __future__ import annotations

import sqlite3
from pathlib import Path

import pytest

from migration_runner import MigrationChecksumError, apply_migrations


def test_applies_pending_migrations_idempotently(tmp_path: Path) -> None:
    mig_dir = tmp_path / "migrations"
    mig_dir.mkdir()
    (mig_dir / "001_accounts.sql").write_text(
        "CREATE TABLE accounts (id INTEGER PRIMARY KEY, name TEXT NOT NULL);",
        encoding="utf-8",
    )
    (mig_dir / "002_seed_note.sql").write_text(
        "ALTER TABLE accounts ADD COLUMN note TEXT NOT NULL DEFAULT '';",
        encoding="utf-8",
    )

    conn = sqlite3.connect(tmp_path / "app.db")
    applied_first = apply_migrations(conn, mig_dir)
    assert applied_first == ["001_accounts.sql", "002_seed_note.sql"]

    applied_second = apply_migrations(conn, mig_dir)
    assert applied_second == []


def test_modified_applied_migration_raises_checksum_error(tmp_path: Path) -> None:
    mig_dir = tmp_path / "migrations"
    mig_dir.mkdir()
    m1 = mig_dir / "001_init.sql"
    m1.write_text("CREATE TABLE items (id INTEGER PRIMARY KEY);", encoding="utf-8")

    conn = sqlite3.connect(tmp_path / "app.db")
    apply_migrations(conn, mig_dir)

    m1.write_text("CREATE TABLE items (id INTEGER PRIMARY KEY, extra TEXT);", encoding="utf-8")
    with pytest.raises(MigrationChecksumError):
        apply_migrations(conn, mig_dir)
