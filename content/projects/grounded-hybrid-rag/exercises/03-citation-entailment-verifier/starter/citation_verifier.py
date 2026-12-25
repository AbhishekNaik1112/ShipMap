"""Claim-level citation parser and grounding verification metrics."""

from __future__ import annotations

import re
from dataclasses import dataclass

CITATION_RE = re.compile(r"\[([a-z0-9_-]+:[0-9]+)\]")
TOKEN_RE = re.compile(r"[a-z0-9_]+")
STOPWORDS = frozenset({"the", "a", "an", "is", "are", "was", "to", "of", "in", "and", "or", "for", "with", "that"})


@dataclass(frozen=True)
class VerificationReport:
    total_claims: int
    supported_claims: int
    total_citations: int
    relevant_citations: int
    citation_recall: float
    citation_precision: float
    fabricated_ids: tuple[str, ...]
    should_abstain: bool


def verify_citations(
    answer_text: str,
    retrieved_chunks: dict[str, str],
    *,
    min_overlap: float = 0.5,
) -> VerificationReport:
    """Verify inline [doc:idx] citations on answer claims against retrieved_chunks."""
    raise NotImplementedError("Implement verify_citations")
