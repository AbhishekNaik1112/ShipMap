# Resumable SSE Stream & Optimistic Reconciliation (TypeScript)

Build a Server-Sent Events (SSE) frame serializer, `Last-Event-ID` replay filter, and optimistic client store with rollback.

## Expected Behavior

- `formatSseFrame(event)` returns:
  `id: <seq>\nevent: <eventType>\ndata: <JSON.stringify(event)>\n\n`
- `replaySince(events, lastEventId)`:
  - If `lastEventId` is `null`, `undefined`, or `""`, returns all events sorted ascending by `seq`.
  - If `lastEventId` cannot be parsed as a non-negative integer, throws an `Error`.
  - Otherwise returns events with `event.seq > parsedId`, sorted ascending by `seq`.
- `OptimisticIssueStore`:
  - `applyOptimistic(issueId, mutationId, patch)`: snapshots prior state (if any), updates local `title`/`status`, sets `pendingMutationId = mutationId`, and returns the updated `IssueState`.
  - `reconcileServerEvent(event)`: ignores duplicates/stale frames (`event.seq <= existing.lastSeq` or already-applied `seq` for that issue) and returns `false`; otherwise updates state (`title`, `status`, `lastSeq = event.seq`), clears `pendingMutationId` if `event.clientMutationId === existing.pendingMutationId`, and returns `true`.
  - `rollbackOptimistic(mutationId)`: restores the pre-optimistic snapshot (or removes a newly created optimistic issue) if `mutationId` is still pending, returning `true` on rollback and `false` otherwise.
