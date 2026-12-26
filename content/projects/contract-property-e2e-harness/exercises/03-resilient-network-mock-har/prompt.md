# Deterministic HAR Network Mock Router (TypeScript)

Implement an in-memory HTTP Archive (HAR) mock router for deterministic end-to-end tests.

## Expected Behavior

- `HarMockRouter(archive, options?)`:
  - `options.strictQueryOrder` (boolean, default `false`): when `false`, query parameters are sorted by `(key, value)` before matching; when `true`, exact query string order is required.
  - `options.onExhausted` (`"fail" | "repeat-last"`, default `"fail"`): controls behavior after all matching entries for an endpoint have been consumed.
- `matchAndReplay(req: MockRequest): MockResponse`:
  - Matches `method.toUpperCase()` and canonical URL (`origin + pathname + normalizedQuery`).
  - Consumes matching HAR entries sequentially in archive order, returning `{ status, headers, body, matchedIndex }`.
  - Lowercases all response header names and removes volatile headers (`content-length`, `transfer-encoding`, `date`).
  - Fails closed by throwing an `Error` if zero entries match (`"Unmatched HAR request: ..."`) or if exhausted when `onExhausted === "fail"`.
- `getUnconsumedCount(): number` returns how many HAR entries have not yet been matched.
- `reset(): void` clears consumption tracking so tests can replay the archive from the beginning.
