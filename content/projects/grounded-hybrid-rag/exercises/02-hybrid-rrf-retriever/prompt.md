# Dense Cosine Search & Reciprocal Rank Fusion (RRF)

Implement dense cosine similarity search and combine multiple ranked lists via Reciprocal Rank Fusion.

## Expected Behavior

- `cosine_similarity(a, b)` raises `ValueError` on mismatched vector lengths or empty vectors, and returns `0.0` if either vector has zero L2 norm.
- `dense_search(query_vec, doc_vectors, *, top_k=5)` returns sorted `(chunk_id, score)` tuples (descending score, ascending `chunk_id` tie-break).
- `reciprocal_rank_fusion(ranked_lists, *, k=60, top_k=5)` accepts a list of ranked `chunk_id` lists, accumulates `1.0 / (k + rank)` using 1-based `rank`, and returns sorted `(chunk_id, rrf_score)` pairs (descending score, ascending `chunk_id` tie-break).
