# N-Gram Contamination & Canary-GUID Leakage Scanner

Implement a benchmark contamination scanner combining normalized token n-gram matching and canary-GUID detection.

## Expected Behavior

- `normalize_tokens(text)` lowercases and extracts `[a-z0-9_]+` tokens, stripping whitespace/punctuation formatting differences.
- `token_ngrams(tokens, n=8)` returns the set of contiguous `n`-token tuples (or empty set if `len(tokens) < n`).
- `scan_contamination(eval_items, corpus_docs, *, ngram_size=8, canary_tokens=())`:
  - Flags any item whose `text` shares at least one normalized `ngram_size`-gram with any document in `corpus_docs`, OR any corpus document containing a configured canary token.
  - Returns `ContaminationReport(contaminated_ids, canary_hits, overlap_details)`.
