"""Contract tests for transactional outbox persistence and relay worker."""

from __future__ import annotations

import sqlite3

import pytest

from outbox_relay import (
    OutboxEvent,
    OutboxRelay,
    create_payment_with_outbox,
    init_outbox_schema,
)


class FakeClock:
    def __init__(self, initial: float = 0.0) -> None:
        self.now = initial

    def __call__(self) -> float:
        return self.now

    def advance(self, seconds: float) -> None:
        self.now += seconds


def _setup_conn() -> sqlite3.Connection:
    conn = sqlite3.connect(":memory:", isolation_level=None)
    init_outbox_schema(conn)
    return conn


def test_atomic_rollback_if_outbox_insert_fails() -> None:
    conn = _setup_conn()
    conn.execute(
        """
        CREATE TRIGGER block_bad_event
        BEFORE INSERT ON outbox_events
        WHEN NEW.event_type = 'forbidden.event'
        BEGIN
            SELECT RAISE(ABORT, 'blocked outbox insert');
        END;
        """
    )

    with pytest.raises(sqlite3.DatabaseError, match="blocked outbox insert"):
        create_payment_with_outbox(
            conn,
            "pay-rollback",
            1500,
            "USD",
            "forbidden.event",
            {"payment_id": "pay-rollback"},
            now=10.0,
        )

    assert conn.execute("SELECT COUNT(*) FROM payments").fetchone()[0] == 0
    assert conn.execute("SELECT COUNT(*) FROM outbox_events").fetchone()[0] == 0


def test_fifo_delivery_exponential_backoff_and_dead_letter() -> None:
    conn = _setup_conn()
    clock = FakeClock(100.0)

    id1 = create_payment_with_outbox(conn, "p1", 1000, "USD", "payment.succeeded", {"id": "p1"}, now=100.0)
    id2 = create_payment_with_outbox(conn, "p2", 2000, "USD", "payment.succeeded", {"id": "p2"}, now=101.0)
    assert id1 < id2

    delivered_ids: list[int] = []

    def dispatcher(event: OutboxEvent) -> bool:
        if event.id == id1:
            raise ConnectionError("webhook endpoint 503")
        delivered_ids.append(event.id)
        return True

    relay = OutboxRelay(conn, dispatcher, max_attempts=3, base_backoff_seconds=2.0, clock=clock)

    clock.now = 102.0
    s1 = relay.run_once(batch_size=10)
    assert (s1.claimed, s1.delivered, s1.retried, s1.dead_lettered) == (2, 1, 1, 0)
    assert delivered_ids == [id2]

    # Attempt 1 failed at t=102 -> backoff = 2.0 * 2^0 = 2.0s -> due at 104.0
    clock.now = 103.5
    s_early = relay.run_once()
    assert s_early.claimed == 0

    clock.now = 104.0
    s2 = relay.run_once()
    assert (s2.claimed, s2.delivered, s2.retried, s2.dead_lettered) == (1, 0, 1, 0)

    # Attempt 2 failed at t=104 -> backoff = 2.0 * 2^1 = 4.0s -> due at 108.0
    clock.now = 108.0
    s3 = relay.run_once()
    assert (s3.claimed, s3.delivered, s3.retried, s3.dead_lettered) == (1, 0, 0, 1)

    # Dead-lettered event is never claimed again
    clock.now = 500.0
    assert relay.run_once().claimed == 0
    row = conn.execute("SELECT status, attempts, last_error FROM outbox_events WHERE id = ?", (id1,)).fetchone()
    assert row[0] == "dead_letter"
    assert row[1] == 3
    assert "503" in row[2]
