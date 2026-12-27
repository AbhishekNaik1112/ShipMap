"""Golden JSONL evaluation dataset loader and slice summarizer."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

VALID_MODES = frozenset({"text", "json"})


def load_golden_cases(path: Path) -> list[dict[str, Any]]:
    """Load and validate golden evaluation cases from a JSONL file."""
    raise NotImplementedError("Implement load_golden_cases")


def summarize_dataset(cases: list[dict[str, Any]]) -> dict[str, Any]:
    """Compute total case count plus sorted category and mode slice counts."""
    raise NotImplementedError("Implement summarize_dataset")
