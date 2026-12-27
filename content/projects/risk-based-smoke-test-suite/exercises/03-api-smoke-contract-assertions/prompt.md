# API Smoke Contract Assertions & Response Inspector

Implement an API smoke contract checker that validates status codes, headers, JSON parsing, and required payload field types across HTTP response payloads.

## Expected Behavior

- `assert_smoke_response(response, expected_status, required_fields=None, required_content_type="application/json")` accepts a `response` dict with `status_code: int`, `headers: dict[str, str]`, and `body: str | bytes`.
- Collect all violations (do not stop at the first failure unless JSON parsing fails for field checks):
  1. `status_code != expected_status` -> violation message mentioning expected vs actual status.
  2. Case-insensitive `Content-Type` header lookup; strip any `; ...` parameters and compare lowercase against `required_content_type.lower()`. Missing or mismatched Content-Type adds a violation.
  3. Decode `bytes` as UTF-8 if needed and parse JSON. Must parse into a JSON object (`dict`); otherwise add a violation and skip field checks.
  4. For each `(field, expected_type)` in `(required_fields or {}).items()`: if missing, add a violation; if present, verify strict type match (if `expected_type is int`, reject `bool` values!).
- Return `{"passed": len(violations) == 0, "violations": violations, "parsed_body": parsed_dict_or_None}`.
- `run_smoke_suite(checks)` runs `assert_smoke_response` across a list of check dicts (`{"name": str, "response": dict, "expected_status": int, "required_fields": ...}`) and returns:
  `{"passed": bool, "total": int, "failed": int, "results": [{"name": str, "passed": bool, "violations": list[str]}]}`.
