"""Tests for cosine similarity and Reciprocal Rank Fusion."""

from __future__ import annotations

import pytest

from hybrid_rrf import cosine_similarity, dense_search, reciprocal_rank_fusion


def test_cosine_similarity_handles_zero_and_mismatch() -> None:
    assert cosine_similarity([1.0, 0.0], [1.0, 0.0]) == pytest.approx(1.0)
    assert cosine_similarity([1.0, 0.0], [0.0, 1.0]) == pytest.approx(0.0)
    assert cosine_similarity([0.0, 0.0], [1.0, 2.0]) == pytest.approx(0.0)
    with pytest.raises(ValueError):
        cosine_similarity([1.0], [1.0, 2.0])


def test_rrf_prefers_consensus_and_breaks_ties_deterministically() -> None:
    bm25_ids = ["doc:a", "doc:consensus", "doc:c"]
    dense_ids = ["doc:d", "doc:consensus", "doc:e"]
    fused = reciprocal_rank_fusion([bm25_ids, dense_ids], k=60, top_k=5)

    assert fused[0][0] == "doc:consensus"
    assert fused[0][1] == pytest.approx(2.0 / 62.0)
    # doc:a and doc:d both rank 1 in a single list -> tie broken ascending by id
    assert [cid for cid, _ in fused[1:3]] == ["doc:a", "doc:d"]


def test_dense_search_orders_deterministically() -> None:
    vecs = {"b": [1.0, 0.0], "a": [1.0, 0.0], "c": [0.0, 1.0]}
    ranked = dense_search([1.0, 0.0], vecs, top_k=2)
    assert [cid for cid, _ in ranked] == ["a", "b"]
