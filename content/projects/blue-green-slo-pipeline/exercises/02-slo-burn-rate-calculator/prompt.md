# Multi-Window SLO Burn-Rate & Error Budget Evaluator (Python)

Implement Google SRE multi-window burn-rate alerting and error-budget freeze evaluation.

## Expected Behavior

- `default_multi_window_rules() -> list[BurnRateRule]` returns the three standard rules:
  1. `fast-page` (`severity="page"`, `long_window_minutes=60`, `short_window_minutes=5`, `burn_rate_threshold=14.4`, `budget_consumed_pct=2.0`)
  2. `medium-page` (`severity="page"`, `long_window_minutes=360`, `short_window_minutes=30`, `burn_rate_threshold=6.0`, `budget_consumed_pct=5.0`)
  3. `slow-ticket` (`severity="ticket"`, `long_window_minutes=4320`, `short_window_minutes=360`, `burn_rate_threshold=1.0`, `budget_consumed_pct=10.0`)
- `compute_burn_rate(sample, slo_target) -> float`:
  - Validates `0.0 < slo_target < 1.0`, `sample.total_requests >= 0`, `0 <= sample.error_requests <= sample.total_requests` (`ValueError` otherwise).
  - Returns `0.0` when `sample.total_requests == 0`; otherwise `(sample.error_requests / sample.total_requests) / (1.0 - slo_target)`.
- `evaluate_burn_alert(rule, *, long_sample, short_sample, slo_target) -> dict`:
  - Computes `long_burn` and `short_burn`.
  - Sets `firing = (long_burn >= rule.burn_rate_threshold) and (short_burn >= rule.burn_rate_threshold)`.
  - Returns `{"rule": rule.name, "severity": rule.severity, "firing": firing, "long_burn_rate": round(long_burn, 4), "short_burn_rate": round(short_burn, 4)}`.
- `compute_error_budget_remaining(total_requests, error_requests, slo_target) -> dict`:
  - Validates inputs (`total_requests > 0`, `0 <= error_requests <= total_requests`, `0.0 < slo_target < 1.0`).
  - Computes `allowed_errors = total_requests * (1.0 - slo_target)`, `remaining_errors = allowed_errors - error_requests`, `remaining_ratio = remaining_errors / allowed_errors`, and `freeze_deploys = remaining_errors <= 0`.
