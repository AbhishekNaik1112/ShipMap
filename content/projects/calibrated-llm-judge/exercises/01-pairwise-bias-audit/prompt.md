# Pairwise Judge Position-Swap & Verbosity Bias Audit

Implement dual-order position-swap resolution and bias telemetry for pairwise LLM judges.

## Expected Behavior

- `PairwiseComparison(pair_id, forward_winner, swapped_winner, len_a, len_b)` where `forward_winner` is the judge's pick on `(A, B)` (`"A" | "B" | "tie"`) and `swapped_winner` is the judge's pick on `(B, A)` (`"A"` means slot 1 = B won, `"B"` means slot 2 = A won).
- `resolve_swapped_verdict(forward_winner, swapped_winner)`:
  - `"A"` + `"B"` -> `"A"` (consistent)
  - `"B"` + `"A"` -> `"B"` (consistent)
  - `"tie"` + `"tie"` -> `"tie"` (consistent)
  - Any mismatch -> `"inconsistent_tie"` (position-biased / unstable)
- `audit_pairwise_bias(comparisons)` computes `total`, `position_bias_rate` (fraction inconsistent), `slot1_bias_count` (picked `"A"` in both orders), and `longer_win_rate` among consistent non-tie verdicts where `len_a != len_b`.
