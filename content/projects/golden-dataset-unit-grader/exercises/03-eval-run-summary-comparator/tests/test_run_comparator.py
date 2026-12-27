"""Contract tests for eval run comparator and regression gate."""

from __future__ import annotations

import pytest

from run_comparator import compare_eval_runs, passes_regression_gate


def test_detects_regressions_even_when_pass_rate_is_flat() -> None:
    baseline = [
        {"case_id": "c-1", "passed": True},
        {"case_id": "c-2", "passed": False},
        {"case_id": "c-3", "passed": True},
        {"case_id": "c-4", "passed": False},
    ]
    candidate = [
        {"case_id": "c-1", "passed": False},
        {"case_id": "c-2", "passed": True},
        {"case_id": "c-3", "passed": True},
        {"case_id": "c-4", "passed": False},
    ]

    summary = compare_eval_runs(baseline, candidate)
    assert summary == {
        "total_cases": 4,
        "baseline_pass_rate": 0.5,
        "candidate_pass_rate": 0.5,
        "delta_pass_rate": 0.0,
        "regressions": ["c-1"],
        "improvements": ["c-2"],
        "unchanged_pass": 1,
        "unchanged_fail": 1,
    }
    assert passes_regression_gate(summary, max_regressions=0) is False
    assert passes_regression_gate(summary, max_regressions=1) is True


def test_passes_gate_on_pure_improvement() -> None:
    baseline = [
        {"case_id": "c-1", "passed": False},
        {"case_id": "c-2", "passed": True},
    ]
    candidate = [
        {"case_id": "c-1", "passed": True},
        {"case_id": "c-2", "passed": True},
    ]

    summary = compare_eval_runs(baseline, candidate)
    assert summary["delta_pass_rate"] == 0.5
    assert summary["regressions"] == []
    assert summary["improvements"] == ["c-1"]
    assert passes_regression_gate(summary) is True


def test_rejects_empty_duplicate_or_mismatched_case_sets() -> None:
    with pytest.raises(ValueError):
        compare_eval_runs([], [])

    with pytest.raises(ValueError):
        compare_eval_runs(
            [{"case_id": "c-1", "passed": True}, {"case_id": "c-1", "passed": False}],
            [{"case_id": "c-1", "passed": True}],
        )

    with pytest.raises(ValueError):
        compare_eval_runs(
            [{"case_id": "c-1", "passed": True}, {"case_id": "c-2", "passed": True}],
            [{"case_id": "c-1", "passed": True}],
        )

    with pytest.raises(ValueError):
        passes_regression_gate({"regressions": []}, max_regressions=-1)
