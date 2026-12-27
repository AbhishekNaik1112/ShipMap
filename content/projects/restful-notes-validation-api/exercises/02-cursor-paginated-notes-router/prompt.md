# Deterministic Cursor-Paginated Notes Store & Router

Implement `encode_cursor`, `decode_cursor`, and `NotesStore` in `starter/notes_router.py`.

## Expected Behavior

- `encode_cursor(created_at, note_id)` encodes `{"created_at": created_at, "id": note_id}` as a URL-safe base64 string.
- `decode_cursor(token)` decodes `token` and validates that `created_at` is an `int` (not `bool`) and `id` is a non-empty `str`; raises `ValueError("Invalid cursor")` on any malformed input.
- `NotesStore.create_note(payload, created_at)`:
  - Validates `title` (non-empty `str`, trimmed >= 1) and `body` (`str`), optional `tags` (`list[str]`). Returns `(422, error_envelope)` if invalid.
  - Assigns sequential IDs `"note-001"`, `"note-002"`, ... and returns `(201, note_dict)`.
- `NotesStore.list_notes(limit=10, cursor=None, tag=None)`:
  - Rejects `limit < 1` or `limit > 50` (or non-int `limit`) with `(400, error_envelope)`.
  - Rejects invalid `cursor` tokens with `(400, error_envelope)`.
  - Filters by `tag` if supplied, sorts ascending by `(created_at, id)`, selects items strictly greater than `(cursor_ts, cursor_id)` when `cursor` is provided, and uses `limit + 1` lookahead to return `(200, {"items": [...], "has_more": bool, "next_cursor": str | None})`.
