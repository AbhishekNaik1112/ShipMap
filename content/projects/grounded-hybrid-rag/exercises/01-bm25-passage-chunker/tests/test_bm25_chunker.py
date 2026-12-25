"""Tests for deterministic chunker and BM25 scorer."""

from __future__ import annotations

import pytest

from bm25_index import BM25Index, Chunk, chunk_document


def test_chunk_document_validates_overlap_and_produces_deterministic_ids() -> None:
    with pytest.raises(ValueError):
        chunk_document("doc1", "hello world", chunk_size=10, overlap=10)

    text = " ".join(f"w{i}" for i in range(25))
    chunks = chunk_document("spec", text, chunk_size=10, overlap=2)
    assert [c.chunk_id for c in chunks] == ["spec:0", "spec:1", "spec:2", "spec:3"]
    assert chunks[1].text.startswith("w8 w9 w10")


def test_bm25_ranks_exact_identifier_and_saturates_spam() -> None:
    chunks = [
        Chunk("c:0", "c", "http 503 service unavailable retry after header"),
        Chunk("c:1", "c", "err_429 " * 30),
        Chunk("c:2", "c", "err_429 rate limit backoff jitter recovery guide"),
    ]
    index = BM25Index(chunks)
    results = index.search("err_429 backoff jitter", top_k=3)
    assert results[0][0] == "c:2"
    assert index.search("unseen_token_xyz") == [("c:0", 0.0), ("c:1", 0.0), ("c:2", 0.0)]
