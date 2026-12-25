"""Deterministic passage chunker and BM25Okapi index."""

from __future__ import annotations

import math
import re
from collections import Counter
from dataclasses import dataclass

TOKEN_RE = re.compile(r"[a-z0-9_]+")


@dataclass(frozen=True)
class Chunk:
    chunk_id: str
    doc_id: str
    text: str


def tokenize(text: str) -> list[str]:
    return TOKEN_RE.findall(text.lower())


def chunk_document(
    doc_id: str,
    text: str,
    *,
    chunk_size: int = 120,
    overlap: int = 20,
) -> list[Chunk]:
    """Split text into deterministic overlapping word chunks."""
    raise NotImplementedError("Implement chunk_document")


class BM25Index:
    def __init__(self, chunks: list[Chunk], *, k1: float = 1.5, b: float = 0.75) -> None:
        self.chunks = chunks
        self.k1 = k1
        self.b = b

    def score(self, query_tokens: list[str], doc_idx: int) -> float:
        """Compute BM25 score for chunk at doc_idx."""
        raise NotImplementedError("Implement BM25Index.score")

    def search(self, query: str, *, top_k: int = 5) -> list[tuple[str, float]]:
        """Return top_k (chunk_id, score) pairs sorted by descending score, then ascending chunk_id."""
        raise NotImplementedError("Implement BM25Index.search")
