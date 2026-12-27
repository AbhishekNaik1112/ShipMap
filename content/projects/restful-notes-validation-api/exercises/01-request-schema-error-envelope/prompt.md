# Strict Payload Validation & RFC 9457 Error Envelopes

Implement `problem_details` and `validate_create_note_payload` in `starter/notes_validation.py`.

## Expected Behavior

- `problem_details(status, title, detail, *, error_type="about:blank", errors=None)` returns:
  `{"type": error_type, "title": title, "status": status, "detail": detail, "errors": list(errors or [])}`.
- `validate_create_note_payload(payload)` checks that `payload` is a `dict` with only allowed keys (`{"title", "body", "url", "tags"}`):
  - Any unknown key adds an error `{"field": key, "message": "Unknown field is not allowed"}`.
  - `title`: required `str`, trimmed length between `3` and `120` inclusive.
  - `body`: required `str`, trimmed length between `1` and `2000` inclusive.
  - `url`: optional (`None` or omitted); when provided as non-None, must be a `str` starting with `"https://"` or `"http://"` with no whitespace.
  - `tags`: optional (defaults to `[]`); when provided, must be a `list` of at most 5 strings each matching `^[a-z0-9-]+$`.
- On success, returns `(normalized_dict, None)` with trimmed `title`/`body`/`url` and `tags` list.
- On failure, returns `(None, problem_details(422, "Validation Failed", "<n> validation error(s) in request payload.", error_type="https://api.example.com/problems/validation-error", errors=errors))`.
