# RESTful Notes & Bookmark API with Validation

Build the validation, pagination, and optimistic concurrency primitives behind a dependable RESTful notes and bookmark service.

## What You Will Build

1. **Request Schema & RFC 9457 Error Envelopes (`01-request-schema-error-envelope`)**: Validate incoming note and bookmark payloads strictly, reject unknown fields, and return predictable Problem Details JSON errors.
2. **Cursor-Paginated Notes Router (`02-cursor-paginated-notes-router`)**: Implement deterministic `(created_at, id)` keyset pagination with opaque base64url cursors and `limit + 1` lookahead.
3. **ETag Conditional Updates (`03-etag-conditional-updates`)**: Stamp every note with a strong `ETag`, support `304 Not Modified` reads, and protect `PATCH` mutations with `If-Match` (`428` / `412`).

## Why It Matters

Every backend API depends on clear error contracts, stable pagination under concurrent writes, and lost-update protection. These primitives flow directly into the idempotent payments and webhook engine later in Track 03.
