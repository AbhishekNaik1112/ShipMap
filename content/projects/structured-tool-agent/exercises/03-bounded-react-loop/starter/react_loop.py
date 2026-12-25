"""Bounded ReAct agent loop with token, step, and stall detection."""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from typing import Any, Callable, Literal

TerminationStatus = Literal["completed", "max_steps", "budget_exceeded", "repeated_call"]


@dataclass(frozen=True)
class ModelTurn:
    action_type: Literal["tool_call", "final_answer"]
    tokens_used: int
    tool_name: str | None = None
    tool_args: dict[str, Any] = field(default_factory=dict)
    answer: str | None = None


@dataclass(frozen=True)
class TraceStep:
    step: int
    tool_name: str
    tool_args: dict[str, Any]
    observation: str


@dataclass(frozen=True)
class AgentResult:
    status: TerminationStatus
    final_answer: str | None
    steps_executed: int
    total_tokens: int
    trace: tuple[TraceStep, ...]


def run_bounded_agent(
    step_fn: Callable[[list[TraceStep]], ModelTurn],
    tool_executor: Callable[[str, dict[str, Any]], str],
    *,
    max_steps: int = 6,
    max_tokens: int = 4000,
    repeat_limit: int = 2,
) -> AgentResult:
    """Run bounded ReAct state machine until completion or budget/stall termination."""
    raise NotImplementedError("Implement run_bounded_agent")
