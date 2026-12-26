"""ACID idempotency key ledger using SQLite and canonical SHA-256 fingerprints."""

from __future__ import annotations

import hashlib
import json
import sqlite3
import time
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any


class IdempotencyConflictError(Exception):
    """Raised when an idempotency key is reused with a different payload."""


class IdempotencyInProgressError(Exception):
    """Raised when a duplicate request arrives while the first is still executing."""


@dataclass(frozen=True)
class PaymentResult:
    replayed: bool
    payment_id: str
    status_code: int
    body: dict[str, Any]


PaymentHandler = Callable[[dict[str, Any]], tuple[str, int, dict[str, Any]]]


def init_ledger_schema(conn: sqlite3.Connection) -> None:
    """Create payments and idempotency_keys tables."""
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS payments (
            id TEXT PRIMARY KEY,
            amount_cents INTEGER NOT NULL,
            currency TEXT NOT NULL,
            created_at REAL NOT NULL
        );
        CREATE TABLE IF NOT EXISTS idempotency_keys (
            key TEXT PRIMARY KEY,
            request_hash TEXT NOT NULL,
            status TEXT NOT NULL CHECK (status IN ('in_progress', 'completed')),
            payment_id TEXT,
            response_status INTEGER,
            response_body TEXT,
            expires_at REAL NOT NULL
        );
        """
    )


def canonical_fingerprint(payload: dict[str, Any]) -> str:
    """Compute deterministic SHA-256 hex digest over sorted canonical JSON."""
    raise NotImplementedError("Implement canonical_fingerprint")


def process_payment(
    conn: sqlite3.Connection,
    idempotency_key: str,
    payload: dict[str, Any],
    handler: PaymentHandler,
    ttl_seconds: float = 3600.0,
    clock: Callable[[], float] = time.time,
) -> PaymentResult:
    """Execute or replay a payment idempotently using SQLite BEGIN IMMEDIATE claims."""
    raise NotImplementedError("Implement process_payment")


def purge_expired_keys(conn: sqlite3.Connection, now: float) -> int:
    """Remove expired idempotency key records and return the number deleted."""
    raise NotImplementedError("Implement purge_expired_keys")
