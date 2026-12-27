"""Markdown specification checklist parser and verification gate evaluator."""

from __future__ import annotations

import re
from pathlib import PurePosixPath
from typing import Any


def parse_spec_markdown(markdown_text: str) -> dict[str, list[str]]:
    """Parse Target Files, Invariants, and Verification sections from spec Markdown.

    Returns:
        {
            "target_files": [str, ...],
            "invariants": [str, ...],
            "verification_commands": [str, ...],
        }
    """
    raise NotImplementedError("Implement parse_spec_markdown")


def evaluate_checklist_coverage(
    spec: dict[str, list[str]],
    command_results: dict[str, int],
) -> dict[str, Any]:
    """Verify every required verification command ran and exited with code 0."""
    raise NotImplementedError("Implement evaluate_checklist_coverage")
