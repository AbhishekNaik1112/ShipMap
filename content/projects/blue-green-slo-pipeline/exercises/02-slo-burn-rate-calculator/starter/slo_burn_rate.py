"""Multi-window SLO burn-rate alerting and error-budget calculator."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any


@dataclass(frozen=True)
class WindowSample:
    total_requests: int
    error_requests: int


@dataclass(frozen=True)
class BurnRateRule:
    name: str
    severity: str
    long_window_minutes: int
    short_window_minutes: int
    burn_rate_threshold: float
    budget_consumed_pct: float


def default_multi_window_rules() -> list[BurnRateRule]:
    """Return standard fast-page, medium-page, and slow-ticket multi-window rules."""
    raise NotImplementedError("Implement default_multi_window_rules")


def compute_burn_rate(sample: WindowSample, slo_target: float) -> float:
    """Compute normalized error-budget burn rate for a single request window."""
    raise NotImplementedError("Implement compute_burn_rate")


def evaluate_burn_alert(
    rule: BurnRateRule,
    *,
    long_sample: WindowSample,
    short_sample: WindowSample,
    slo_target: float,
) -> dict[str, Any]:
    """Evaluate a multi-window burn-rate alert rule requiring both windows to exceed threshold."""
    raise NotImplementedError("Implement evaluate_burn_alert")


def compute_error_budget_remaining(
    total_requests: int,
    error_requests: int,
    slo_target: float,
) -> dict[str, Any]:
    """Compute remaining error budget and deployment freeze status."""
    raise NotImplementedError("Implement compute_error_budget_remaining")
