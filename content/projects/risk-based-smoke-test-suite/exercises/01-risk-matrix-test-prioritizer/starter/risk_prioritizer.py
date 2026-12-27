"""Risk-based test case prioritization and smoke budget selector."""

from __future__ import annotations

from typing import Any


def score_test_cases(cases: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Score test cases by impact * likelihood, assign tiers, and sort deterministically."""
    raise NotImplementedError("Implement score_test_cases")


def select_smoke_suite(
    scored_cases: list[dict[str, Any]],
    max_duration_ms: int,
) -> dict[str, Any]:
    """Select highest-priority tests fitting inside max_duration_ms."""
    raise NotImplementedError("Implement select_smoke_suite")
