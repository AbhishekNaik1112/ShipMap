"""Unbiased pass@k estimator and benchmark report formatter."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Iterable, Sequence


@dataclass(frozen=True)
class TaskCounts:
    task_id: str
    total_samples: int
    passing_samples: int


def estimate_pass_at_k(n: int, c: int, k: int) -> float:
    """Compute unbiased pass@k = 1 - C(n - c, k) / C(n, k) without factorial overflow."""
    raise NotImplementedError("Implement estimate_pass_at_k")


def evaluate_benchmark(
    tasks: Sequence[TaskCounts], ks: Iterable[int] = (1, 5, 10)
) -> dict[str, object]:
    """Aggregate mean unbiased pass@k across tasks for each k."""
    raise NotImplementedError("Implement evaluate_benchmark")


def format_markdown_report(summary: dict[str, object]) -> str:
    """Render deterministic Markdown summary table for pass@k metrics."""
    raise NotImplementedError("Implement format_markdown_report")
