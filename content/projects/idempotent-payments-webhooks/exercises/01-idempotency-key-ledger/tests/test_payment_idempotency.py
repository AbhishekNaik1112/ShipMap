"""Contract tests for SQLite idempotency key ledger."""

from __future__ import annotations

import sqlite3

import pytest

from payment_idempotency import (
    IdempotencyConflictError,
    IdempotencyInProgressError,
    canonical_fingerprint,
    init_ledger_schema,
    process_payment,
    purge_expired_keys,
)


def _setup_conn() -> sqlite3.Connection:
    conn = sqlite3.connect(":memory:", isolation_level=None)
    init_ledger_schema(conn)
    return conn


def test_canonical_replay_and_single_execution() -> None:
    conn = _setup_conn()
    calls = 0

    def handler(payload: dict) -> tuple[str, int, dict]:
        nonlocal calls
        calls += 1
        return ("pay_001", 201, {"id": "pay_001", "amount_cents": payload["amount_cents"]})

    now = 1000.0
    r1 = process_payment(
        conn,
        "idem-abc",
        {"amount_cents": 2500, "currency": "USD"},
        handler,
        clock=lambda: now,
    )
    assert r1.replayed is False
    assert r1.payment_id == "pay_001"
    assert calls == 1

    # Different key insertion order must yield identical canonical fingerprint and replay
    assert canonical_fingerprint({"currency": "USD", "amount_cents": 2500}) == canonical_fingerprint(
        {"amount_cents": 2500, "currency": "USD"}
    )
    r2 = process_payment(
        conn,
        "idem-abc",
        {"currency": "USD", "amount_cents": 2500},
        handler,
        clock=lambda: now + 5.0,
    )
    assert r2.replayed is True
    assert r2.payment_id == "pay_001"
    assert r2.status_code == 201
    assert calls == 1


def test_payload_mismatch_and_in_progress_conflict() -> None:
    conn = _setup_conn()

    def handler(payload: dict) -> tuple[str, int, dict]:
        return ("pay_002", 201, {"ok": True})

    process_payment(conn, "idem-xyz", {"amount_cents": 1000, "currency": "USD"}, handler, clock=lambda: 100.0)

    with pytest.raises(IdempotencyConflictError):
        process_payment(
            conn,
            "idem-xyz",
            {"amount_cents": 9900, "currency": "USD"},
            handler,
            clock=lambda: 101.0,
        )

    # Simulate concurrent in-progress claim
    conn.execute(
        "INSERT INTO idempotency_keys(key, request_hash, status, expires_at) VALUES (?, ?, 'in_progress', ?)",
        ("idem-busy", canonical_fingerprint({"amount_cents": 500, "currency": "USD"}), 500.0),
    )
    with pytest.raises(IdempotencyInProgressError):
        process_payment(
            conn,
            "idem-busy",
            {"amount_cents": 500, "currency": "USD"},
            handler,
            clock=lambda: 150.0,
        )


def test_failed_handler_releases_claim_and_expiry_purge() -> None:
    conn = _setup_conn()

    def failing_handler(payload: dict) -> tuple[str, int, dict]:
        raise RuntimeError("gateway timeout")

    with pytest.raises(RuntimeError, match="gateway timeout"):
        process_payment(
            conn,
            "idem-retry",
            {"amount_cents": 4200, "currency": "EUR"},
            failing_handler,
            ttl_seconds=60.0,
            clock=lambda: 200.0,
        )

    # Retry succeeds because failed claim was rolled back/deleted
    res = process_payment(
        conn,
        "idem-retry",
        {"amount_cents": 4200, "currency": "EUR"},
        lambda p: ("pay_retry", 201, {"id": "pay_retry"}),
        ttl_seconds=60.0,
        clock=lambda: 205.0,
    )
    assert res.replayed is False
    assert res.payment_id == "pay_retry"

    assert purge_expired_keys(conn, now=264.0) == 0
    assert purge_expired_keys(conn, now=265.0) == 1
