"""Deterministic text and structural JSON unit grader."""

from __future__ import annotations

import json
from typing import Any


def normalize_text(raw: str) -> str:
    """Normalize line endings to LF and strip outer whitespace."""
    raise NotImplementedError("Implement normalize_text")


def strict_equal(expected: Any, actual: Any) -> bool:
    """Recursively compare JSON-compatible values without bool/int confusion."""
    raise NotImplementedError("Implement strict_equal")


def grade_case(case: dict[str, Any], candidate_output: str) -> dict[str, Any]:
    """Grade candidate_output against a golden case in text or json mode."""
    raise NotImplementedError("Implement grade_case")
