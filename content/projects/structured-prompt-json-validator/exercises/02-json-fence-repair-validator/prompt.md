# Fenced JSON Extraction & Pydantic Validation Feedback

Implement `extract_json_block` and `validate_model_json` in `starter/json_repair.py` using Pydantic v2 (`StrictPayloadModel`).

## Expected Behavior

- `extract_json_block(raw_text)`:
  - If `raw_text` contains a Markdown code fence (```` ```json ... ``` ```` or ```` ``` ... ``` ````), returns the trimmed inner text.
  - Otherwise scans left-to-right for balanced `{...}` or `[...]` spans (tracking JSON string literals `"..."` and `\"` escapes) and returns the first balanced block that parses via `json.loads`.
  - Raises `ValueError("No JSON block found")` if no valid JSON block exists.
- `validate_model_json(raw_text, model_cls)`:
  - Calls `extract_json_block(raw_text)` and `json.loads(...)`, then `model_cls.model_validate(data)`.
  - On success, returns `(validated_model, None)`.
  - On `ValueError` or `json.JSONDecodeError`, returns `(None, f"JSON parse error: {exc}")`.
  - On Pydantic `ValidationError`, formats each error in `exc.errors()` as `f"{path}: {err['msg']}"` (where `path = '.'.join(str(p) for p in err['loc']) or 'root'`), joined by `"; "`, and returns `(None, feedback)`.
