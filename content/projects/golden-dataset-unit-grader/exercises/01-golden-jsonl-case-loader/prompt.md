# Golden JSONL Dataset Loader & Slice Summary

Implement a canonical JSONL dataset loader and slice summary utility for golden evaluation suites.

## Expected Behavior

- `load_golden_cases(path)` reads a `.jsonl` file line by line (skipping blank/whitespace-only lines).
- Each non-blank line must parse as a JSON object (`dict`) containing:
  - `case_id`: non-empty `str`
  - `category`: non-empty `str`
  - `mode`: `"text"` or `"json"`
  - `input`: present and not `None`
  - `expected`: present and not `None` (note: `0`, `False`, `""`, `{}` are valid!)
- Raise `ValueError` including the 1-indexed line number (e.g., `"Line 3: ..."`) on invalid JSON, non-object rows, missing/invalid fields, or duplicate `case_id` values.
- Raise `ValueError` if no valid cases exist in the file.
- `summarize_dataset(cases)` returns `{"total_cases": int, "by_category": dict[str, int], "by_mode": dict[str, int]}` with keys sorted alphabetically.
