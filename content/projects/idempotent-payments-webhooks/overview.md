# Idempotent Payments & Webhook Delivery Engine

Build the core backend reliability primitives behind payment APIs: ACID idempotency-key deduplication, transactional outbox event publishing, and cryptographic webhook verification.

## What You Will Build

1. **Idempotency-Key Ledger (`01-idempotency-key-ledger`)**: SQLite `BEGIN IMMEDIATE` key claiming, deterministic canonical JSON SHA-256 payload fingerprinting, conflict and concurrent-in-progress rejection, and cached response replay.
2. **Transactional Outbox Relay (`02-transactional-outbox-worker`)**: Single-transaction payment + outbox persistence, ordered batch claiming, exponential backoff scheduling, and dead-letter exhaustion handling.
3. **HMAC Webhook Verifier (`03-hmac-webhook-verifier`)**: Stripe-style `t=<ts>,v1=<hex>` signer and constant-time verifier with replay-window enforcement and multi-secret zero-downtime rotation.

## Why It Matters

Network retries, worker crashes, and webhook replay attempts are everyday facts in production APIs. Without idempotency keys, transactional outboxes, and signed timestamps, retries silently double-charge users or drop downstream state transitions.
