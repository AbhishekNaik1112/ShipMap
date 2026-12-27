"""Contract tests for risk-matrix test prioritizer."""

from __future__ import annotations

import pytest

from risk_prioritizer import score_test_cases, select_smoke_suite


def test_scores_tiers_and_deterministic_tiebreaking() -> None:
    cases = [
        {"id": "prefs-theme", "impact": 1, "likelihood": 3, "duration_ms": 50},
        {"id": "checkout-pay", "impact": 5, "likelihood": 4, "duration_ms": 400},
        {"id": "auth-login", "impact": 5, "likelihood": 3, "duration_ms": 120},
        {"id": "profile-edit", "impact": 2, "likelihood": 4, "duration_ms": 80},
        {"id": "search-sort", "impact": 4, "likelihood": 2, "duration_ms": 60},
    ]

    scored = score_test_cases(cases)
    assert [(c["id"], c["risk_score"], c["tier"]) for c in scored] == [
        ("checkout-pay", 20, "P0-smoke"),
        ("auth-login", 15, "P0-smoke"),
        ("search-sort", 8, "P1-regression"),
        ("profile-edit", 8, "P1-regression"),
        ("prefs-theme", 3, "P2-nightly"),
    ]


def test_select_smoke_suite_respects_duration_budget() -> None:
    scored = score_test_cases(
        [
            {"id": "t-slow-high", "impact": 5, "likelihood": 5, "duration_ms": 500},
            {"id": "t-fast-p0", "impact": 4, "likelihood": 4, "duration_ms": 100},
            {"id": "t-med-p1", "impact": 3, "likelihood": 3, "duration_ms": 150},
            {"id": "t-tiny-p2", "impact": 1, "likelihood": 2, "duration_ms": 20},
        ]
    )

    plan = select_smoke_suite(scored, max_duration_ms=260)
    assert plan == {
        "selected_ids": ["t-fast-p0", "t-med-p1"],
        "skipped_ids": ["t-slow-high", "t-tiny-p2"],
        "total_duration_ms": 250,
        "covered_risk_score": 25,
    }


@pytest.mark.parametrize(
    "bad_cases",
    [
        [{"id": "", "impact": 3, "likelihood": 3, "duration_ms": 10}],
        [{"id": "a", "impact": 6, "likelihood": 3, "duration_ms": 10}],
        [{"id": "a", "impact": True, "likelihood": 3, "duration_ms": 10}],
        [{"id": "a", "impact": 3, "likelihood": 0, "duration_ms": 10}],
        [{"id": "a", "impact": 3, "likelihood": 3, "duration_ms": 0}],
        [
            {"id": "dup", "impact": 3, "likelihood": 3, "duration_ms": 10},
            {"id": "dup", "impact": 2, "likelihood": 2, "duration_ms": 10},
        ],
    ],
)
def test_rejects_invalid_case_inputs(bad_cases: list[dict]) -> None:
    with pytest.raises(ValueError):
        score_test_cases(bad_cases)

    with pytest.raises(ValueError):
        select_smoke_suite([], max_duration_ms=-1)
