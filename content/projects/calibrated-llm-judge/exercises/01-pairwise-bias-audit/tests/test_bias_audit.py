"""Tests for pairwise judge position-swap and verbosity bias auditing."""

from __future__ import annotations

import pytest

from bias_audit import PairwiseComparison, audit_pairwise_bias, resolve_swapped_verdict


def test_resolve_swapped_verdict_consistency() -> None:
    assert resolve_swapped_verdict("A", "B") == "A"
    assert resolve_swapped_verdict("B", "A") == "B"
    assert resolve_swapped_verdict("tie", "tie") == "tie"
    assert resolve_swapped_verdict("A", "A") == "inconsistent_tie"
    assert resolve_swapped_verdict("A", "tie") == "inconsistent_tie"


def test_audit_pairwise_bias_metrics() -> None:
    rows = [
        PairwiseComparison("p1", "A", "B", len_a=120, len_b=40),
        PairwiseComparison("p2", "B", "A", len_a=50, len_b=200),
        PairwiseComparison("p3", "A", "A", len_a=80, len_b=80),
        PairwiseComparison("p4", "tie", "tie", len_a=60, len_b=90),
    ]
    report = audit_pairwise_bias(rows)
    assert report.total == 4
    assert report.consistent_count == 3
    assert report.position_bias_rate == pytest.approx(0.25)
    assert report.slot1_bias_count == 1
    assert report.longer_win_rate == pytest.approx(1.0)
