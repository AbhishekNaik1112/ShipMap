"""Tests for atomic idempotent usage metering ledger."""

from __future__ import annotations

from pathlib import Path

import pytest

from usage_meter import (
    IdempotencyConflictError,
    QuotaExceededError,
    UsageMeterLedger,
)


def test_idempotent_retry_and_conflict_detection(tmp_path: Path) -> None:
    ledger = UsageMeterLedger(tmp_path / "meter.db")
    try:
        ledger.set_quota("tenant-a", 100)

        first = ledger.record_usage(
            tenant_id="tenant-a",
            idempotency_key="req-001",
            metric="api_calls",
            units=25,
        )
        assert first.deduplicated is False
        assert first.remaining_quota == 75

        retry = ledger.record_usage(
            tenant_id="tenant-a",
            idempotency_key="req-001",
            metric="api_calls",
            units=25,
        )
        assert retry.deduplicated is True
        assert retry.remaining_quota == 75
        assert ledger.get_balance("tenant-a") == (25, 100)

        with pytest.raises(IdempotencyConflictError):
            ledger.record_usage(
                tenant_id="tenant-a",
                idempotency_key="req-001",
                metric="api_calls",
                units=30,
            )
    finally:
        ledger.close()


def test_quota_exceeded_rolls_back_atomically(tmp_path: Path) -> None:
    ledger = UsageMeterLedger(tmp_path / "meter.db")
    try:
        ledger.set_quota("tenant-b", 40)
        ledger.record_usage(
            tenant_id="tenant-b",
            idempotency_key="req-a",
            metric="storage_mb",
            units=30,
        )

        with pytest.raises(QuotaExceededError):
            ledger.record_usage(
                tenant_id="tenant-b",
                idempotency_key="req-b",
                metric="storage_mb",
                units=15,
            )

        assert ledger.get_balance("tenant-b") == (30, 40)

        # Rejected key must not block a smaller valid charge using a fresh key
        ok = ledger.record_usage(
            tenant_id="tenant-b",
            idempotency_key="req-c",
            metric="storage_mb",
            units=10,
        )
        assert ok.remaining_quota == 0
        assert ledger.get_balance("tenant-b") == (40, 40)
    finally:
        ledger.close()
