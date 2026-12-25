"""Tests for unbiased pass@k estimator and report generation."""

from __future__ import annotations

import pytest

from pass_at_k import TaskCounts, estimate_pass_at_k, evaluate_benchmark, format_markdown_report


def test_unbiased_pass_at_k_edge_cases_and_large_n() -> None:
    assert estimate_pass_at_k(10, 0, 1) == pytest.approx(0.0)
    assert estimate_pass_at_k(10, 6, 5) == pytest.approx(1.0)
    # 1 - C(8, 2)/C(10, 2) = 1 - 28/45 = 17/45
    assert estimate_pass_at_k(10, 2, 2) == pytest.approx(17.0 / 45.0)
    # Large n >= 200 must not overflow float factorials
    val = estimate_pass_at_k(300, 30, 5)
    assert 0.0 < val < 1.0

    with pytest.raises(ValueError):
        estimate_pass_at_k(4, 2, 5)


def test_evaluate_benchmark_and_markdown_table() -> None:
    tasks = [
        TaskCounts("t1", total_samples=10, passing_samples=10),
        TaskCounts("t2", total_samples=10, passing_samples=0),
    ]
    summary = evaluate_benchmark(tasks, ks=(1, 5))
    assert summary["tasks"] == 2
    assert summary["metrics"]["pass@1"] == pytest.approx(0.5)
    assert summary["metrics"]["pass@5"] == pytest.approx(0.5)
    md = format_markdown_report(summary)
    assert "pass@1" in md and "50.0%" in md
