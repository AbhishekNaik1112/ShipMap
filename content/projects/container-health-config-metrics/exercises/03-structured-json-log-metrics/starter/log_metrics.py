"""Single-line structured JSON logger and request metrics aggregator."""

from __future__ import annotations

import json
import math
from typing import Any

VALID_LEVELS = frozenset({"DEBUG", "INFO", "WARNING", "ERROR"})


def format_log_record(
    ts: str,
    level: str,
    service: str,
    route: str,
    status_code: int,
    latency_ms: float,
) -> str:
    """Format a single-line structured JSON log record."""
    raise NotImplementedError("Implement format_log_record")


def aggregate_log_metrics(log_lines: list[str]) -> dict[str, Any]:
    """Aggregate request count, 5xx error rate, p95 latency, and malformed line count."""
    raise NotImplementedError("Implement aggregate_log_metrics")
