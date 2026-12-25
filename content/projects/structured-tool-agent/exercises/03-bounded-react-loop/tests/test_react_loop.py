"""Tests for bounded ReAct state machine."""

from __future__ import annotations

from react_loop import ModelTurn, TraceStep, run_bounded_agent


def test_agent_completes_within_budget_and_records_trace() -> None:
    turns = iter([
        ModelTurn(action_type="tool_call", tokens_used=120, tool_name="lookup", tool_args={"id": "42"}),
        ModelTurn(action_type="final_answer", tokens_used=80, answer="Ticket 42 is resolved."),
    ])

    result = run_bounded_agent(
        lambda _trace: next(turns),
        lambda name, args: f"{name}:{args['id']}=ok",
        max_steps=5,
        max_tokens=1000,
    )
    assert result.status == "completed"
    assert result.final_answer == "Ticket 42 is resolved."
    assert result.total_tokens == 200
    assert len(result.trace) == 1


def test_agent_halts_on_repeated_identical_tool_call() -> None:
    def stuck_model(_trace: list[TraceStep]) -> ModelTurn:
        return ModelTurn(action_type="tool_call", tokens_used=50, tool_name="search", tool_args={"q": "x", "k": 3})

    result = run_bounded_agent(
        stuck_model,
        lambda _n, _a: "no matches",
        max_steps=10,
        max_tokens=5000,
        repeat_limit=2,
    )
    assert result.status == "repeated_call"
    assert result.final_answer is None
    assert result.steps_executed <= 2


def test_agent_halts_on_token_budget_exceeded() -> None:
    def expensive_model(_trace: list[TraceStep]) -> ModelTurn:
        return ModelTurn(action_type="tool_call", tokens_used=600, tool_name="read", tool_args={"p": "a"})

    result = run_bounded_agent(expensive_model, lambda _n, _a: "data", max_steps=10, max_tokens=500)
    assert result.status == "budget_exceeded"
