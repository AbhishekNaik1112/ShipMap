"""Tests for typed tool dispatcher and workspace path sandboxing."""

from __future__ import annotations

from pathlib import Path

import pytest
from pydantic import BaseModel, ConfigDict

from tool_dispatcher import (
    ApprovalDeniedError,
    SecurityPolicyError,
    ToolRegistry,
    UnknownToolError,
    safe_resolve_path,
)


class ReadFileArgs(BaseModel):
    model_config = ConfigDict(extra="forbid")
    path: str


def test_safe_resolve_path_blocks_traversal_and_absolute_paths(tmp_path: Path) -> None:
    root = tmp_path / "workspace"
    root.mkdir()
    target = safe_resolve_path(root, "src/app.py")
    assert target == (root / "src" / "app.py").resolve()

    with pytest.raises(SecurityPolicyError):
        safe_resolve_path(root, "../secret.txt")

    with pytest.raises(SecurityPolicyError):
        safe_resolve_path(root, str((tmp_path / "outside.txt").resolve()))


def test_registry_enforces_allowlist_and_approval() -> None:
    reg = ToolRegistry()
    reg.register("write_note", ReadFileArgs, lambda args: f"wrote:{args.path}", requires_approval=True)

    with pytest.raises(UnknownToolError):
        reg.dispatch("exec_shell", {"cmd": "ls"})

    with pytest.raises(ApprovalDeniedError):
        reg.dispatch("write_note", {"path": "notes.md"}, approval_fn=lambda _n, _a: False)

    assert reg.dispatch("write_note", {"path": "notes.md"}, approval_fn=lambda _n, _a: True) == "wrote:notes.md"
