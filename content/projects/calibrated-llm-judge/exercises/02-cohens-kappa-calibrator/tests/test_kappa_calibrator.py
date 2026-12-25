"""Tests for Cohen's kappa inter-annotator calibration."""

from __future__ import annotations

import pytest

from kappa_calibrator import calibrate_judge, cohens_kappa


def test_majority_class_dummy_judge_fails_kappa_gate() -> None:
    human = ["pass"] * 9 + ["fail"]
    dummy_judge = ["pass"] * 10
    res = calibrate_judge(human, dummy_judge, min_kappa=0.61)
    assert res.observed_agreement == pytest.approx(0.9)
    assert res.kappa == pytest.approx(0.0)
    assert res.passed_gate is False


def test_degenerate_single_class_agreement_does_not_divide_by_zero() -> None:
    assert cohens_kappa(["pass", "pass", "pass"], ["pass", "pass", "pass"]) == pytest.approx(1.0)


def test_substantial_agreement_passes_gate() -> None:
    human = ["pass", "pass", "fail", "fail", "pass", "fail", "pass", "fail"]
    judge = ["pass", "pass", "fail", "fail", "pass", "pass", "pass", "fail"]
    res = calibrate_judge(human, judge, min_kappa=0.61)
    assert res.kappa > 0.7
    assert res.passed_gate is True
