# Deterministic Passage Chunker & BM25Okapi Index

Implement a deterministic sliding-window text chunker and a BM25Okapi lexical retriever.

## Expected Behavior

- `tokenize(text)` extracts lowercase alphanumeric tokens (`[a-z0-9_]+`).
- `chunk_document(doc_id, text, *, chunk_size=120, overlap=20)` splits words into overlapping windows, validates `0 <= overlap < chunk_size`, and produces `Chunk(chunk_id=f"{doc_id}:{idx}", doc_id=doc_id, text=...)`.
- `BM25Index(chunks, k1=1.5, b=0.75)` computes document lengths, average chunk length, and smoothed Robertson-Sparck Jones IDF: `log((N - df + 0.5) / (df + 0.5) + 1.0)`.
- `search(query, top_k=5)` returns `list[tuple[str, float]]` sorted by descending score, breaking ties by ascending `chunk_id`.
