# Risk-Matrix Test Prioritizer & Smoke Budget Selector

Implement a risk-based test case scorer and time-budgeted smoke suite selector.

## Expected Behavior

- `score_test_cases(cases)` accepts a list of dicts with keys `id: str`, `impact: int`, `likelihood: int`, and `duration_ms: int`.
- Raise `ValueError` if `id` is blank or duplicated, `impact` or `likelihood` is outside `1..5` (or a `bool`), or `duration_ms <= 0`.
- For each case, compute `risk_score = impact * likelihood` and assign:
  - `"P0-smoke"` when `risk_score >= 15`
  - `"P1-regression"` when `8 <= risk_score <= 14`
  - `"P2-nightly"` when `risk_score < 8`
- Return new case dicts (do not mutate input dicts) sorted by `(-risk_score, duration_ms, id)`.
- `select_smoke_suite(scored_cases, max_duration_ms)` raises `ValueError` if `max_duration_ms < 0`, iterates in priority order (`(-risk_score, duration_ms, id)`), and selects cases whenever `total_duration_ms + duration_ms <= max_duration_ms`.
- Return `{"selected_ids": list[str], "skipped_ids": list[str], "total_duration_ms": int, "covered_risk_score": int}`.
