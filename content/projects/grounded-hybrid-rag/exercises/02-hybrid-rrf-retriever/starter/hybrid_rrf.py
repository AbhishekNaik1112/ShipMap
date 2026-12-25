"""Dense cosine retrieval and Reciprocal Rank Fusion (RRF)."""

from __future__ import annotations

import math
from collections import defaultdict
from typing import Sequence


def cosine_similarity(a: Sequence[float], b: Sequence[float]) -> float:
    """Compute cosine similarity in [-1.0, 1.0], returning 0.0 for zero-norm vectors."""
    raise NotImplementedError("Implement cosine_similarity")


def dense_search(
    query_vec: Sequence[float],
    doc_vectors: dict[str, Sequence[float]],
    *,
    top_k: int = 5,
) -> list[tuple[str, float]]:
    """Rank doc_vectors by descending cosine similarity with deterministic tie-breaking."""
    raise NotImplementedError("Implement dense_search")


def reciprocal_rank_fusion(
    ranked_lists: Sequence[Sequence[str]],
    *,
    k: int = 60,
    top_k: int = 5,
) -> list[tuple[str, float]]:
    """Fuse multiple 1-based ranked chunk_id lists via RRF: sum(1 / (k + rank))."""
    raise NotImplementedError("Implement reciprocal_rank_fusion")
