"""Deterministic repository file selector and context bundle formatter."""

from __future__ import annotations

import fnmatch
from pathlib import Path
from typing import Any

DEFAULT_IGNORED_DIRS = frozenset(
    {".git", ".venv", "__pycache__", "node_modules", ".pytest_cache", "dist"}
)
DEFAULT_IGNORED_FILES = frozenset({".env", ".DS_Store"})


def select_repo_files(
    repo_root: Path,
    include_globs: list[str] | None = None,
    ignore_patterns: list[str] | None = None,
    max_bytes: int | None = None,
) -> dict[str, Any]:
    """Select repository files deterministically with ignore rules and optional byte cap.

    Returns:
        {
            "root": str(repo_root),
            "files": [{"path": str, "size_bytes": int, "content": str}, ...],
            "total_bytes": int,
            "omitted_paths": [str, ...],
        }
    """
    raise NotImplementedError("Implement select_repo_files")


def format_context_bundle(bundle: dict[str, Any]) -> str:
    """Render a deterministic plain-text bundle from select_repo_files output."""
    raise NotImplementedError("Implement format_context_bundle")
