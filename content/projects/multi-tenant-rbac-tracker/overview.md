# Multi-Tenant RBAC Issue Tracker & Usage Metering

Build the core authorization, real-time state synchronization, and usage-metering primitives behind a multi-tenant issue tracker.

## What You Will Build

1. **Tenant RBAC Policy Guard (`01-tenant-rbac-policy-guard`)**: Fail-closed TypeScript authorization evaluator enforcing tenant isolation before role capability and resource-lock checks.
2. **SSE Optimistic Event Log (`02-sse-optimistic-event-log`)**: Monotonic `Last-Event-ID` SSE frame serializer, reconnect replay filter, and optimistic mutation store with rollback.
3. **Idempotent Usage Meter (`03-idempotent-usage-meter`)**: Transactional SQLite usage ledger deduplicating retries by `(tenant_id, idempotency_key)` and rejecting quota overages atomically.

## Why It Matters

Multi-tenant SaaS failures rarely stem from UI styling — they happen when an admin in Tenant A reads Tenant B records, reconnects drop SSE updates or duplicate optimistic writes, or concurrent billing retries overshoot tenant quotas.
