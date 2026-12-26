"""Constant-time HMAC-SHA256 webhook signer and replay-safe verifier."""

from __future__ import annotations

import hashlib
import hmac
import time
from collections.abc import Callable
from dataclasses import dataclass
from typing import Literal

FailureReason = Literal[
    "missing_header",
    "malformed_header",
    "expired_timestamp",
    "invalid_signature",
]


class WebhookVerificationError(Exception):
    """Raised when webhook signature or replay-window verification fails."""

    def __init__(self, reason: FailureReason, message: str) -> None:
        super().__init__(message)
        self.reason = reason


@dataclass(frozen=True)
class VerifiedWebhook:
    timestamp: int
    matched_signature: str


def sign_webhook_payload(payload: bytes, secret: str, timestamp: int) -> str:
    """Create a Stripe-style `t=<timestamp>,v1=<hex>` signature header."""
    raise NotImplementedError("Implement sign_webhook_payload")


def verify_webhook_signature(
    payload: bytes,
    signature_header: str | None,
    secrets: list[str],
    tolerance_seconds: int = 300,
    clock: Callable[[], float] = time.time,
) -> VerifiedWebhook:
    """Verify webhook header timestamp tolerance and HMAC-SHA256 signature."""
    raise NotImplementedError("Implement verify_webhook_signature")
