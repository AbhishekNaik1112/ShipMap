"""Normalized n-gram and canary-GUID benchmark contamination scanner."""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Mapping, Sequence

TOKEN_RE = re.compile(r"[a-z0-9_]+")


@dataclass(frozen=True)
class ContaminationReport:
    contaminated_ids: tuple[str, ...]
    canary_hits: tuple[str, ...]
    overlap_details: dict[str, list[str]]


def normalize_tokens(text: str) -> list[str]:
    return TOKEN_RE.findall(text.lower())


def token_ngrams(tokens: Sequence[str], n: int = 8) -> set[tuple[str, ...]]:
    """Build set of contiguous n-token tuples."""
    raise NotImplementedError("Implement token_ngrams")


def scan_contamination(
    eval_items: Mapping[str, str],
    corpus_docs: Mapping[str, str],
    *,
    ngram_size: int = 8,
    canary_tokens: Sequence[str] = (),
) -> ContaminationReport:
    """Scan eval_items against corpus_docs for normalized n-gram overlap and canary hits."""
    raise NotImplementedError("Implement scan_contamination")
