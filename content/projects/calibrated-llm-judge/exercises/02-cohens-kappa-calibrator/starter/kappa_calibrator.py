"""Cohen's kappa inter-annotator agreement and judge calibration gate."""

from __future__ import annotations

from collections import Counter
from dataclasses import dataclass
from typing import Sequence


@dataclass(frozen=True)
class CalibrationResult:
    observed_agreement: float
    expected_agreement: float
    kappa: float
    passed_gate: bool
    band_label: str


def landis_koch_band(kappa: float) -> str:
    if kappa < 0.0:
        return "poor"
    if kappa <= 0.20:
        return "slight"
    if kappa <= 0.40:
        return "fair"
    if kappa <= 0.60:
        return "moderate"
    if kappa <= 0.80:
        return "substantial"
    return "almost_perfect"


def cohens_kappa(human_labels: Sequence[str], judge_labels: Sequence[str]) -> float:
    """Compute categorical Cohen's kappa handling degenerate P_e == 1.0 safely."""
    raise NotImplementedError("Implement cohens_kappa")


def calibrate_judge(
    human_labels: Sequence[str],
    judge_labels: Sequence[str],
    *,
    min_kappa: float = 0.61,
) -> CalibrationResult:
    """Evaluate judge calibration against human gold labels and enforce min_kappa."""
    raise NotImplementedError("Implement calibrate_judge")
