"""Pairwise LLM-as-a-Judge position-swap and verbosity bias auditor."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal, Sequence

JudgePick = Literal["A", "B", "tie"]
ResolvedVerdict = Literal["A", "B", "tie", "inconsistent_tie"]


@dataclass(frozen=True)
class PairwiseComparison:
    pair_id: str
    forward_winner: JudgePick
    swapped_winner: JudgePick
    len_a: int
    len_b: int


@dataclass(frozen=True)
class BiasAuditReport:
    total: int
    consistent_count: int
    position_bias_rate: float
    slot1_bias_count: int
    longer_win_rate: float | None


def resolve_swapped_verdict(
    forward_winner: JudgePick, swapped_winner: JudgePick
) -> ResolvedVerdict:
    """Resolve (A,B) and (B,A) judge picks into a consistent verdict or inconsistent_tie."""
    raise NotImplementedError("Implement resolve_swapped_verdict")


def audit_pairwise_bias(comparisons: Sequence[PairwiseComparison]) -> BiasAuditReport:
    """Compute position-bias rate, slot-1 bias count, and longer-response win rate."""
    raise NotImplementedError("Implement audit_pairwise_bias")
