# Seeded Property-Based Fuzzer & Shrinker (Python Stdlib)

Implement a deterministic property-based testing engine and greedy counterexample shrinker in pure Python stdlib.

## Expected Behavior

- Generators return callables `(rng: random.Random) -> Any`:
  - `gen_int(min_value, max_value)`
  - `gen_list_of_ints(min_len, max_len, min_val, max_val)`
  - `gen_text(min_len, max_len, alphabet="abcdefghijklmnopqrstuvwxyz0123456789-_")`
- Shrinkers return strictly simpler candidate lists without duplicates:
  - `shrink_int(value, min_value=0)` moves toward `0` (respecting `min_value` when `value >= min_value`).
  - `shrink_list(items, min_len=0)` tries shorter lists (respecting `min_len`) and element-wise `shrink_int` reductions.
  - `shrink_text(value, min_len=0)` tries shorter substrings/deletions (respecting `min_len`) and simpler characters (`"a"`).
- `check_property(predicate, generator, shrinker, *, examples=100, seed=42, max_shrink_steps=200) -> FuzzReport`:
  - Uses an isolated `rng = random.Random(seed)` to test up to `examples` generated inputs.
  - Treats either `predicate(x) is False` or an uncaught exception from `predicate(x)` as a failure.
  - On first failure, greedily walks `shrinker(current)` up to `max_shrink_steps`, picking the first candidate that still fails, and returns `FuzzReport(passed=False, examples_run=..., seed=seed, failure=PropertyFailure(...))`.
  - If all examples pass, returns `FuzzReport(passed=True, examples_run=examples, seed=seed, failure=None)`.
