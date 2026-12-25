"""Unified diff parser and assertion-tampering policy auditor."""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class FileDiff:
    path: str
    added_lines: tuple[str, ...]
    removed_lines: tuple[str, ...]


@dataclass(frozen=True)
class DiffAuditResult:
    approved: bool
    touched_files: tuple[str, ...]
    violations: tuple[str, ...]


def parse_unified_diff(patch_text: str) -> list[FileDiff]:
    """Parse git unified diff into per-file added/removed line collections."""
    raise NotImplementedError("Implement parse_unified_diff")


def audit_patch(
    patch_text: str,
    *,
    allow_test_edits: bool = False,
    protected_prefixes: tuple[str, ...] = ("tests/",),
) -> DiffAuditResult:
    """Audit unified diff for protected test edits, deleted assertions, and skip markers."""
    raise NotImplementedError("Implement audit_patch")
