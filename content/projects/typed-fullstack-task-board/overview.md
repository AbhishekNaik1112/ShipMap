# Typed Fullstack Task Board with Search & Filters

Build the shared client-server type contracts, URL-synchronized filtering, and optimistic UI rollback logic for a typed task board in Node 22 erasable TypeScript.

## What You Will Build

1. **Shared Task DTO & Transition Contract (`01-shared-task-dto-contract`)**: Parse untrusted JSON payloads into a discriminated union result and enforce workflow status transitions identically for client and server.
2. **URL Query Filter Parser & Serializer (`02-url-query-filter-serializer`)**: Normalize hand-edited URL query strings into safe filter defaults, serialize canonical non-default query strings, and filter/sort board items deterministically.
3. **Optimistic Mutation Queue & Rollback (`03-optimistic-mutation-rollback`)**: Snapshot pre-edit records per mutation ID, reconcile server responses, and roll back failures without clobbering newer edits.

## Why It Matters

Fullstack bugs usually happen at the seams: client and server disagree on fields, browser refreshes lose filter state, or failed network requests leave stale optimistic UI behind. These three foundations prepare you for the multi-tenant RBAC tracker later in Track 04.
