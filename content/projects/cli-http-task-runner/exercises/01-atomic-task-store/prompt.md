# Atomic JSON Task Store & CLI State Machine

Implement a crash-safe local JSON task store and thin CLI entrypoint supporting `add`, `list`, and `transition` operations.

## Expected Behavior

- Store schema includes `{"schema_version": 1, "tasks": [...]}` where each task tracks `id`, `title`, `status` (`pending`, `in_progress`, `done`, `failed`), and `attempts`.
- `save_store(path, data)` must write serialized JSON to a temporary file created inside `path.parent`, flush + `os.fsync`, and atomically swap via `os.replace`. If an exception occurs mid-write, the original file must remain untouched and the temporary file cleaned up.
- `transition_task(store, task_id, next_status)` enforces valid transitions:
  - `pending` -> `in_progress`
  - `in_progress` -> `done` or `failed`
  - `failed` -> `pending` (for retry)
  - Reject any other transition (including `done` -> anything) with `ValueError`.
- The CLI writes JSON results to `stdout` and error diagnostics to `stderr`.
