# Exact Text & Structural JSON Unit Grader

Implement a deterministic unit grader supporting both normalized `"text"` comparisons and structural `"json"` comparisons with strict boolean-vs-integer type checking.

## Expected Behavior

- `normalize_text(raw)` replaces `\r\n` and `\r` with `\n` and strips outer leading/trailing whitespace.
- `strict_equal(expected, actual)` recursively compares nested dicts, lists, and scalars, returning `False` whenever one side is a `bool` and the other is an `int`/`float` (preventing Python's `True == 1` and `False == 0` pitfall).
- `grade_case(case, candidate_output)` grades `candidate_output: str` against `case`:
  - If `case["mode"] == "text"`: compare `normalize_text(str(case["expected"]))` against `normalize_text(candidate_output)`. Return `{"case_id": ..., "passed": True, "reason": "match"}` on pass, or `{"case_id": ..., "passed": False, "reason": "text_mismatch", "expected": expected_norm, "actual": actual_norm}` on failure.
  - If `case["mode"] == "json"`: parse `candidate_output` with `json.loads`. If parsing fails, return `{"case_id": ..., "passed": False, "reason": "invalid_json", "expected": case["expected"], "actual": candidate_output}`. Otherwise compare with `strict_equal(case["expected"], parsed)`: return `reason: "match"` on pass or `reason: "json_mismatch"` on failure.
  - Raise `ValueError` for unsupported `case["mode"]`.
