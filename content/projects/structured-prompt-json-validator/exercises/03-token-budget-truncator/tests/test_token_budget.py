"""Unit tests for deterministic context-window token budgeting."""

from __future__ import annotations

import pytest

from token_budget import (
    BudgetExceededError,
    ContextBlock,
    estimate_tokens,
    pack_context_blocks,
)


def test_estimate_tokens_and_priority_packing_preserves_original_order() -> None:
    assert estimate_tokens("") == 0
    assert estimate_tokens("abcd") == 1
    assert estimate_tokens("abcde") == 2

    blocks = [
        ContextBlock(name="system", text="a" * 20, pinned=True),        # 5 tokens
        ContextBlock(name="low_ex", text="b" * 24, pinned=False, priority=1),   # 6 tokens
        ContextBlock(name="high_ex", text="c" * 20, pinned=False, priority=10), # 5 tokens
        ContextBlock(name="query", text="d" * 16, pinned=True),         # 4 tokens
    ]
    # total context 25 - reserved 10 = 15 available input tokens
    # pinned = 5 + 4 = 9 tokens; remaining = 6 -> high_ex (5) fits, low_ex (6) dropped
    packed = pack_context_blocks(
        blocks,
        max_context_tokens=25,
        reserved_output_tokens=10,
    )
    assert packed["available_input_tokens"] == 15
    assert packed["used_tokens"] == 14
    assert [b.name for b in packed["kept"]] == ["system", "high_ex", "query"]
    assert packed["dropped"] == ["low_ex"]


def test_pinned_overflow_raises_budget_exceeded_error() -> None:
    blocks = [
        ContextBlock(name="system", text="x" * 40, pinned=True),  # 10 tokens
        ContextBlock(name="query", text="y" * 40, pinned=True),   # 10 tokens
    ]
    with pytest.raises(BudgetExceededError):
        pack_context_blocks(blocks, max_context_tokens=20, reserved_output_tokens=5)


def test_invalid_budget_parameters_raise_value_error() -> None:
    with pytest.raises(ValueError):
        pack_context_blocks([], max_context_tokens=0, reserved_output_tokens=0)
    with pytest.raises(ValueError):
        pack_context_blocks([], max_context_tokens=100, reserved_output_tokens=100)
