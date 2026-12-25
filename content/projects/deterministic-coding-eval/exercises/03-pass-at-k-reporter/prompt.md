# Unbiased `pass@k` Estimator & Eval Summary Report

Implement the unbiased `pass@k` estimator from Chen et al. (2021) and aggregate multi-task trial outcomes into JSON and Markdown reports.

## Expected Behavior

- `estimate_pass_at_k(n, c, k)` validates `n >= k >= 1` and `0 <= c <= n`.
  - If `n - c < k`, returns `1.0`.
  - Otherwise computes `1.0 - prod((n - c - i) / (n - i) for i in range(k))` without factorial overflow.
- `evaluate_benchmark(task_counts, ks=(1, 5, 10))` computes mean `pass@k` across tasks for each `k` where every task has `n >= k`, returning `{ "tasks": int, "metrics": { "pass@1": ..., ... } }`.
- `format_markdown_report(summary)` renders a deterministic Markdown table with `tabular`-aligned percentages.
