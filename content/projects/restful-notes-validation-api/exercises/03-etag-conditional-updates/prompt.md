# Optimistic Concurrency with ETag & If-Match Guards

Implement `compute_etag` and `ConditionalNotesService` in `starter/etag_notes.py` to enforce RFC 9110 conditional reads (`If-None-Match`) and optimistic concurrency updates (`If-Match`).

## Expected Behavior

- `compute_etag(note)` computes a deterministic quoted strong ETag `f'"{digest}"'` from `hashlib.sha256` over canonical JSON (`sort_keys=True`) of `{"id": note["id"], "title": note["title"], "body": note["body"], "version": note["version"]}` (first 16 hex chars).
- `ConditionalNotesService.create_note(title, body)`:
  - Stores a new note (`id="note-1"`, etc., `version=1`) and returns `(201, {"ETag": etag}, copy_of_note)`.
- `ConditionalNotesService.get_note(note_id, if_none_match=None)`:
  - Missing note -> `(404, {}, problem_details(404, ...))`.
  - Matching `if_none_match == current_etag` -> `(304, {"ETag": current_etag}, None)`.
  - Otherwise -> `(200, {"ETag": current_etag}, copy_of_note)`.
- `ConditionalNotesService.patch_note(note_id, updates, if_match=None)`:
  - Missing note -> `(404, {}, problem_details(404, ...))`.
  - `if_match is None` or blank -> `(428, {"ETag": current_etag}, problem_details(428, "Precondition Required", ...))`.
  - `if_match.strip() != current_etag` -> `(412, {"ETag": current_etag}, problem_details(412, "Precondition Failed", ...))`.
  - Validates `title`/`body` if present in `updates` (must be non-empty stripped `str`, else `(422, {"ETag": current_etag}, problem_details(422, ...))` without bumping version).
  - Applies updates, increments `version += 1`, computes new ETag, and returns `(200, {"ETag": new_etag}, copy_of_note)`.
