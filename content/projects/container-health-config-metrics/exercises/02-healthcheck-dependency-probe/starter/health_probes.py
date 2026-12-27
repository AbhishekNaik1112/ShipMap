"""Liveness and readiness probe evaluators for containerized services."""

from __future__ import annotations

from typing import Any


def evaluate_liveness(
    process_alive: bool,
    event_loop_lag_ms: float,
    max_lag_ms: float = 500.0,
) -> tuple[int, dict[str, Any]]:
    """Return HTTP status and JSON body for a process liveness probe."""
    raise NotImplementedError("Implement evaluate_liveness")


def evaluate_readiness(
    dependencies: dict[str, dict[str, Any]],
) -> tuple[int, dict[str, Any]]:
    """Aggregate critical vs. optional dependency health into a readiness response."""
    raise NotImplementedError("Implement evaluate_readiness")
