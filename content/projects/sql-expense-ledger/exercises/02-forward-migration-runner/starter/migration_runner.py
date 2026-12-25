"""Forward-only SQLite migration runner with SHA-256 checksum verification."""

from __future__ import annotations

import hashlib
import sqlite3
from pathlib import Path


class MigrationChecksumError(ValueError):
    """Raised when an already-applied migration script was modified on disk."""


def sha256_text(content: str) -> str:
    return hashlib.sha256(content.encode("utf-8")).hexdigest()


def apply_migrations(conn: sqlite3.Connection, migrations_dir: Path) -> list[str]:
    """Apply pending sorted *.sql migrations and return list of newly applied versions."""
    raise NotImplementedError("Implement forward-only apply_migrations")
