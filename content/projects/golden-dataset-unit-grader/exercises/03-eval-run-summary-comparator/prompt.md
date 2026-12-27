# Evaluation Run Comparator & Regression Gate

Implement a case-level evaluation run comparator and regression gate that catches pass-to-fail regressions even when overall pass rates stay flat or rise.

## Expected Behavior

- `compare_eval_runs(baseline_results, candidate_results)` accepts two lists of `{"case_id": str, "passed": bool}` dicts.
- Raise `ValueError` if either list is empty, contains duplicate `case_id` entries, or if the baseline and candidate `case_id` sets differ.
- Return:
  - `total_cases`: `int`
  - `baseline_pass_rate`: `round(passed / total, 4)`
  - `candidate_pass_rate`: `round(passed / total, 4)`
  - `delta_pass_rate`: `round(candidate_pass_rate - baseline_pass_rate, 4)`
  - `regressions`: sorted list of `case_id` (baseline `True` -> candidate `False`)
  - `improvements`: sorted list of `case_id` (baseline `False` -> candidate `True`)
  - `unchanged_pass`: count of `True` -> `True`
  - `unchanged_fail`: count of `False` -> `False`
- `passes_regression_gate(comparison, max_regressions=0)` raises `ValueError` if `max_regressions < 0` and returns `len(comparison["regressions"]) <= max_regressions`.
