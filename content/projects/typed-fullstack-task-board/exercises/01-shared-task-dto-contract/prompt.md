# Shared Task DTO Parser & Workflow Transition Contract

Implement `parseCreateTaskDto` and `canTransitionTaskStatus` in `starter/task_contract.ts` using pure, Node 22 erasable TypeScript.

## Expected Behavior

- `parseCreateTaskDto(raw)`:
  - Checks `raw` is a non-null plain object (not an array). Rejects unknown keys outside `{"title", "priority", "tags"}`.
  - `title`: required string, trimmed length `2..100` inclusive.
  - `priority`: required string in `["low", "medium", "high"]`.
  - `tags`: optional (defaults to `[]`); when provided, must be an array of at most `5` strings, each non-empty after trimming and lowercased.
  - Returns `{ ok: true, data: { title, priority, tags } }` when valid, or `{ ok: false, errors }` with `{ field, message }` entries for every failing field.
- `canTransitionTaskStatus(from, to)`:
  - Allowed transitions:
    - `"todo"` -> `"in_progress"`
    - `"in_progress"` -> `"done"` or `"todo"`
    - `"done"` -> `"in_progress"`
  - Returns `false` for all other pairs (including `from === to` or `"todo"` -> `"done"`).
