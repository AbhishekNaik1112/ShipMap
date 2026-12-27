"""Unified diff path extractor and scope boundary validator."""

from __future__ import annotations

import fnmatch
from typing import Any


def extract_diff_paths(diff_text: str) -> list[dict[str, str | None]]:
    """Extract old/new file paths and change types from a git unified diff."""
    raise NotImplementedError("Implement extract_diff_paths")


def check_diff_scope(
    diff_text: str,
    allowed_patterns: list[str],
    protected_patterns: list[str] | None = None,
) -> dict[str, Any]:
    """Verify all paths touched in diff_text match allowed_patterns and avoid protected_patterns."""
    raise NotImplementedError("Implement check_diff_scope")
