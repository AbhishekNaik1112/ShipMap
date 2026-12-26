"""Contract tests for HMAC webhook signer and replay verifier."""

from __future__ import annotations

import pytest

from webhook_verifier import (
    WebhookVerificationError,
    sign_webhook_payload,
    verify_webhook_signature,
)


def test_sign_and_verify_with_secret_rotation() -> None:
    payload = b'{"event":"payment.succeeded","amount_cents":4200}'
    old_secret = "whsec_old_123"
    new_secret = "whsec_new_456"
    ts = 1_700_000_000

    header_old = sign_webhook_payload(payload, old_secret, ts)
    header_new = sign_webhook_payload(payload, new_secret, ts)
    sig_old = header_old.split("v1=")[1]
    sig_new = header_new.split("v1=")[1]
    combined_header = f"t={ts},v0=legacyignored,v1={sig_old},v1={sig_new}"

    verified = verify_webhook_signature(
        payload,
        combined_header,
        secrets=[new_secret],
        tolerance_seconds=300,
        clock=lambda: float(ts + 120),
    )
    assert verified.timestamp == ts
    assert verified.matched_signature == sig_new

    verified_old = verify_webhook_signature(
        payload,
        header_old,
        secrets=[new_secret, old_secret],
        tolerance_seconds=300,
        clock=lambda: float(ts + 10),
    )
    assert verified_old.matched_signature == sig_old


def test_rejects_tampered_payload_and_expired_timestamps() -> None:
    payload = b'{"event":"invoice.paid"}'
    secret = "whsec_live_abc"
    ts = 1_700_000_000
    header = sign_webhook_payload(payload, secret, ts)

    with pytest.raises(WebhookVerificationError) as exc_tampered:
        verify_webhook_signature(
            b'{"event":"invoice.paid","tampered":true}',
            header,
            secrets=[secret],
            clock=lambda: float(ts + 5),
        )
    assert exc_tampered.value.reason == "invalid_signature"

    with pytest.raises(WebhookVerificationError) as exc_expired:
        verify_webhook_signature(
            payload,
            header,
            secrets=[secret],
            tolerance_seconds=300,
            clock=lambda: float(ts + 301),
        )
    assert exc_expired.value.reason == "expired_timestamp"


def test_rejects_missing_and_malformed_headers() -> None:
    payload = b"{}"
    for bad in (None, "", "   "):
        with pytest.raises(WebhookVerificationError) as exc:
            verify_webhook_signature(payload, bad, secrets=["s1"], clock=lambda: 100.0)
        assert exc.value.reason == "missing_header"

    for malformed in ("v1=abc", "t=notanint,v1=abc", "t=100,v0=onlyv0"):
        with pytest.raises(WebhookVerificationError) as exc:
            verify_webhook_signature(payload, malformed, secrets=["s1"], clock=lambda: 100.0)
        assert exc.value.reason == "malformed_header"
