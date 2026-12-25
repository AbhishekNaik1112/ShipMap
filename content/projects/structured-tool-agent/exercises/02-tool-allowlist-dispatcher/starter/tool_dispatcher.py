"""Typed allowlist tool dispatcher with workspace path guards."""

from __future__ import annotations

from dataclasses import dataclass
from pathlib import Path
from typing import Any, Callable

from pydantic import BaseModel


class UnknownToolError(KeyError):
    """Raised when an agent requests a tool outside the explicit allowlist."""


class SecurityPolicyError(PermissionError):
    """Raised when a tool argument violates workspace path or policy bounds."""


class ApprovalDeniedError(PermissionError):
    """Raised when a mutating tool lacks required human approval."""


@dataclass(frozen=True)
class ToolSpec:
    name: str
    input_model: type[BaseModel]
    handler: Callable[[BaseModel], Any]
    requires_approval: bool = False


def safe_resolve_path(workspace_root: Path, raw_path: str) -> Path:
    """Resolve raw_path strictly within workspace_root or raise SecurityPolicyError."""
    raise NotImplementedError("Implement safe_resolve_path")


class ToolRegistry:
    def __init__(self) -> None:
        self._tools: dict[str, ToolSpec] = {}

    def register(
        self,
        name: str,
        input_model: type[BaseModel],
        handler: Callable[[BaseModel], Any],
        *,
        requires_approval: bool = False,
    ) -> None:
        raise NotImplementedError("Implement ToolRegistry.register")

    def dispatch(
        self,
        name: str,
        raw_args: dict[str, Any],
        *,
        approval_fn: Callable[[str, BaseModel], bool] | None = None,
    ) -> Any:
        raise NotImplementedError("Implement ToolRegistry.dispatch")
