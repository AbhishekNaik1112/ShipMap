# Grounded Hybrid RAG with Citation Verification

Build a transparent hybrid retrieval and citation-verification pipeline from first principles—combining lexical BM25 precision, dense cosine similarity, Reciprocal Rank Fusion, and claim-level attribution checks.

## What You Will Build

1. **Deterministic Chunker & BM25 Scorer (`01-bm25-passage-chunker`)**: Sliding-window word chunking with stable `doc_id:chunk_idx` IDs and a pure-Python BM25Okapi scorer with configurable `k1` and `b`.
2. **Hybrid RRF Retriever (`02-hybrid-rrf-retriever`)**: Cosine similarity scorer with zero-norm guards merged with BM25 rankings using Cormack et al.'s Reciprocal Rank Fusion (`1 / (60 + rank)`).
3. **Citation Entailment Verifier (`03-citation-entailment-verifier`)**: Sentence-level `[doc_id:chunk_id]` parser verifying cited IDs against retrieved context and flagging unsupported or fabricated citations.

## Why It Matters

Production RAG failures rarely stem from model weights alone—they happen when chunkers drop headings, vector-only search misses exact error codes, or generators attach plausible-looking citations that do not support the claim.
