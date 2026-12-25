# Claim-Level Citation Parser & Grounding Verifier

Implement a grounding verifier that parses `[doc_id:chunk_idx]` citations on answer sentences, checks them against retrieved context, and computes citation recall and precision.

## Expected Behavior

- Parse inline citations matching `\[([a-z0-9_-]+:[0-9]+)\]` from each non-empty sentence.
- Reject any citation ID missing from `retrieved_chunks` as `fabricated_citation`.
- Measure deterministic lexical support between the sentence's content tokens (excluding stop words) and each cited chunk's tokens: a citation supports the claim if overlap ratio `|claim_tokens & chunk_tokens| / |claim_tokens| >= min_overlap`.
- Return a `VerificationReport` with `supported_claims`, `total_claims`, `citation_recall`, `citation_precision`, `fabricated_ids`, and `should_abstain` (`True` if any fabricated ID exists or `citation_recall < 1.0`).
