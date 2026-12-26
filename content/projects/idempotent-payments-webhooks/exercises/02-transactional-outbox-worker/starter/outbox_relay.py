"""Transactional outbox persistence and deterministic relay worker."""

from __future__ import annotations

import json
import sqlite3
import time
from collections.abc import Callable
from dataclasses import dataclass
from typing import Any


@dataclass(frozen=True)
class OutboxEvent:
    id: int
    event_type: str
    payload: dict[str, Any]
    attempts: int
    created_at: float


@dataclass(frozen=True)
class RelayRunStats:
    claimed: int
    delivered: int
    retried: int
    dead_lettered: int


DispatcherFn = Callable[[OutboxEvent], bool | None]


def init_outbox_schema(conn: sqlite3.Connection) -> None:
    """Create payments and outbox_events tables."""
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS payments (
            id TEXT PRIMARY KEY,
            amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
            currency TEXT NOT NULL,
            created_at REAL NOT NULL
        );
        CREATE TABLE IF NOT EXISTS outbox_events (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            payment_id TEXT NOT NULL,
            event_type TEXT NOT NULL,
            payload_json TEXT NOT NULL,
            status TEXT NOT NULL CHECK (status IN ('pending', 'processing', 'delivered', 'dead_letter')),
            attempts INTEGER NOT NULL DEFAULT 0,
            next_attempt_at REAL NOT NULL,
            created_at REAL NOT NULL,
            last_error TEXT
        );
        """
    )


def create_payment_with_outbox(
    conn: sqlite3.Connection,
    payment_id: str,
    amount_cents: int,
    currency: str,
    event_type: str,
    payload: dict[str, Any],
    now: float,
) -> int:
    """Atomically persist a payment and its pending outbox event in one transaction."""
    raise NotImplementedError("Implement create_payment_with_outbox")


class OutboxRelay:
    """Polls due outbox events, dispatches them, and applies backoff or dead-lettering."""

    def __init__(
        self,
        conn: sqlite3.Connection,
        dispatcher: DispatcherFn,
        max_attempts: int = 3,
        base_backoff_seconds: float = 2.0,
        clock: Callable[[], float] = time.monotonic,
    ) -> None:
        if max_attempts < 1 or base_backoff_seconds <= 0:
            raise ValueError("max_attempts must be >= 1 and base_backoff_seconds > 0")
        self.conn = conn
        self.dispatcher = dispatcher
        self.max_attempts = max_attempts
        self.base_backoff_seconds = float(base_backoff_seconds)
        self._clock = clock

    def run_once(self, batch_size: int = 10) -> RelayRunStats:
        """Claim and dispatch up to batch_size due outbox events."""
        raise NotImplementedError("Implement OutboxRelay.run_once")
