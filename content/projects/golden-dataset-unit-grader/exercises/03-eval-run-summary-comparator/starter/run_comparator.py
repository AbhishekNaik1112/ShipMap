"""Case-level evaluation run comparator and CI regression gate."""

from __future__ import annotations

from typing import Any


def compare_eval_runs(
    baseline_results: list[dict[str, Any]],
    candidate_results: list[dict[str, Any]],
) -> dict[str, Any]:
    """Compare baseline and candidate eval runs case by case."""
    raise NotImplementedError("Implement compare_eval_runs")


def passes_regression_gate(
    comparison: dict[str, Any],
    max_regressions: int = 0,
) -> bool:
    """Return True if regressions count is within max_regressions."""
    raise NotImplementedError("Implement passes_regression_gate")
