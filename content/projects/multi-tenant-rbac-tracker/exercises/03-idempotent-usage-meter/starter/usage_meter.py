"""Atomic idempotent usage metering and quota enforcement in SQLite."""

from __future__ import annotations

import hashlib
import sqlite3
from dataclasses import dataclass
from pathlib import Path


class QuotaExceededError(Exception):
    """Raised when a usage charge exceeds a tenant's remaining quota."""


class IdempotencyConflictError(Exception):
    """Raised when an idempotency key is reused with a different metric or unit count."""


@dataclass(frozen=True)
class UsageChargeResult:
    status: str
    tenant_id: str
    idempotency_key: str
    units_charged: int
    remaining_quota: int
    deduplicated: bool


class UsageMeterLedger:
    def __init__(self, db_path: str | Path) -> None:
        raise NotImplementedError("Implement UsageMeterLedger.__init__")

    def set_quota(self, tenant_id: str, quota_limit: int) -> None:
        raise NotImplementedError("Implement set_quota")

    def record_usage(
        self,
        *,
        tenant_id: str,
        idempotency_key: str,
        metric: str,
        units: int,
    ) -> UsageChargeResult:
        raise NotImplementedError("Implement record_usage inside BEGIN IMMEDIATE")

    def get_balance(self, tenant_id: str) -> tuple[int, int]:
        raise NotImplementedError("Implement get_balance")

    def close(self) -> None:
        raise NotImplementedError("Implement close")
