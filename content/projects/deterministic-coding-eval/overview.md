# Deterministic Coding Eval Harness with `pass@k`

Build a reproducible coding evaluation harness from dataset ingestion to sandboxed subprocess grading and statistically sound `pass@k` reporting.

## What You Will Build

1. **Task & Trial JSONL Contract (`01-task-trial-schema`)**: Pydantic v2 validation for benchmark tasks and candidate trials with deterministic SHA-256 prompt hashing and duplicate trial guards.
2. **Isolated Subprocess Grader (`02-isolated-subprocess-grader`)**: Temp-directory execution under strict timeouts and scrubbed environment variables returning granular `passed`, `failed`, `timed_out`, and `error` outcomes.
3. **Unbiased `pass@k` Reporter (`03-pass-at-k-reporter`)**: Overflow-safe implementation of `1 - C(n - c, k) / C(n, k)` aggregated across tasks into JSON and Markdown tables.

## Why It Matters

Evaluating code generation in-process or reporting naive `c / n` plug-in scores leads to silent contamination and noisy model rankings. Every real benchmark harness starts with strict trial schemas, process isolation, and unbiased estimators.
