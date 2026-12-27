"""Deterministic context-window token budgeting and priority block pruning."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any


class BudgetExceededError(ValueError):
    """Raised when pinned blocks exceed available input token budget."""


@dataclass(frozen=True)
class ContextBlock:
    name: str
    text: str
    pinned: bool = False
    priority: int = 0


def estimate_tokens(text: str) -> int:
    """Deterministically estimate token count as ceil(len(text) / 4)."""
    raise NotImplementedError("Implement estimate_tokens")


def pack_context_blocks(
    blocks: list[ContextBlock],
    *,
    max_context_tokens: int,
    reserved_output_tokens: int,
) -> dict[str, Any]:
    """Pack pinned and prioritized optional blocks within available input budget."""
    raise NotImplementedError("Implement pack_context_blocks")
