# Golden Dataset & Deterministic Unit Grader Basics

Reliable AI and software evaluations depend on disciplined test harnesses. Before running expensive subprocess sandboxes or statistical estimators, benchmark engineers build clean golden datasets, strict output normalizers, and case-level regression diffs.

## What You Will Build

1. **Golden JSONL Case Loader (`01-golden-jsonl-case-loader`)**: Stream and validate golden JSONL evaluation cases with line-numbered diagnostics, unique `case_id` enforcement, and category summaries.
2. **Exact & JSON Match Unit Grader (`02-exact-json-match-grader`)**: Normalize whitespace/line endings for text answers, structurally compare JSON objects, and prevent Python's `True == 1` type-confusion trap.
3. **Eval Run Summary Comparator (`03-eval-run-summary-comparator`)**: Compare baseline and candidate runs case-by-case to expose hidden regressions, improvements, and missing-case drift.

## Why It Matters

An aggregate pass rate that goes up by 2% can still hide broken critical behavior if new passes mask silent regressions. Mastering golden datasets and deterministic grading prevents misleading benchmark scores.
