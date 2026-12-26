"""Tests for multi-window SLO burn-rate calculator."""

from __future__ import annotations

import pytest

from slo_burn_rate import (
    WindowSample,
    compute_burn_rate,
    compute_error_budget_remaining,
    default_multi_window_rules,
    evaluate_burn_alert,
)


def test_multi_window_alert_fires_and_resets_when_short_window_recovers() -> None:
    fast_rule = default_multi_window_rules()[0]
    assert fast_rule.burn_rate_threshold == 14.4

    # 99.9% SLO -> error budget 0.001. 2% errors = 20x burn rate (> 14.4)
    outage_long = WindowSample(total_requests=10000, error_requests=200)
    outage_short = WindowSample(total_requests=1000, error_requests=20)
    firing = evaluate_burn_alert(
        fast_rule,
        long_sample=outage_long,
        short_sample=outage_short,
        slo_target=0.999,
    )
    assert firing["firing"] is True
    assert firing["severity"] == "page"
    assert firing["long_burn_rate"] == pytest.approx(20.0)

    # Once short 5m window recovers to 0% errors, alert stops firing immediately
    recovered_short = WindowSample(total_requests=1000, error_requests=0)
    reset = evaluate_burn_alert(
        fast_rule,
        long_sample=outage_long,
        short_sample=recovered_short,
        slo_target=0.999,
    )
    assert reset["firing"] is False


def test_zero_traffic_and_error_budget_freeze() -> None:
    assert compute_burn_rate(WindowSample(total_requests=0, error_requests=0), 0.999) == 0.0

    healthy_budget = compute_error_budget_remaining(
        total_requests=100_000,
        error_requests=25,
        slo_target=0.999,
    )
    assert healthy_budget["freeze_deploys"] is False
    assert healthy_budget["remaining_errors"] == pytest.approx(75.0)

    exhausted_budget = compute_error_budget_remaining(
        total_requests=100_000,
        error_requests=120,
        slo_target=0.999,
    )
    assert exhausted_budget["freeze_deploys"] is True

    with pytest.raises(ValueError):
        compute_burn_rate(WindowSample(total_requests=10, error_requests=2), 1.0)
