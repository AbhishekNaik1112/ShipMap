# Deterministic Context Window Token Budgeter

Implement `estimate_tokens` and `pack_context_blocks` in `starter/token_budget.py`.

## Expected Behavior

- `estimate_tokens(text)` returns `0` for `""`, otherwise `(len(text) + 3) // 4`.
- `pack_context_blocks(blocks, *, max_context_tokens, reserved_output_tokens)`:
  - Validates `max_context_tokens > 0` and `0 <= reserved_output_tokens < max_context_tokens` (else `ValueError`).
  - Computes `available_input_tokens = max_context_tokens - reserved_output_tokens`.
  - Sums tokens for all `pinned=True` blocks; if `pinned_tokens > available_input_tokens`, raises `BudgetExceededError`.
  - Ranks `pinned=False` blocks by `(-block.priority, original_index)` and greedily includes each block whose tokens fit within the remaining budget.
  - Returns `{"kept": kept_blocks, "dropped": dropped_names, "used_tokens": used_tokens, "available_input_tokens": available_input_tokens}` where both `kept` (list of `ContextBlock`) and `dropped` (list of block `name` strings) preserve original input order.
