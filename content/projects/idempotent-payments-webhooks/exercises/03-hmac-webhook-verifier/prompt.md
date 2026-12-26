# Constant-Time HMAC Webhook Signer & Replay Verifier

Implement a Stripe-style `t=<ts>,v1=<hex>` webhook signature generator and verifier supporting replay-window checks and zero-downtime secret rotation.

## Expected Behavior

- `sign_webhook_payload(payload: bytes, secret: str, timestamp: int) -> str`:
  - Computes `HMAC-SHA256` with `secret.encode("utf-8")` over `f"{timestamp}.".encode("utf-8") + payload`.
  - Returns `f"t={timestamp},v1={hex_digest}"`.
- `verify_webhook_signature(payload, signature_header, secrets, tolerance_seconds=300, clock=time.time) -> VerifiedWebhook`:
  - Validates inputs (`secrets` must contain at least one non-empty secret, `tolerance_seconds >= 0`, else raise `ValueError`).
  - Failure order with `WebhookVerificationError(reason, message)`:
    1. `"missing_header"`: `signature_header` is `None` or whitespace-only.
    2. `"malformed_header"`: header cannot be parsed into an integer `t=<int>` and one or more `v1=<hex>` entries (ignore unknown version tags like `v0=...`).
    3. `"expired_timestamp"`: `abs(clock() - timestamp) > tolerance_seconds`.
    4. `"invalid_signature"`: none of the `(secret, v1_sig)` pairs match `expected_sig` under `hmac.compare_digest`.
  - On success, returns `VerifiedWebhook(timestamp=timestamp, matched_signature=matched_v1)`.
