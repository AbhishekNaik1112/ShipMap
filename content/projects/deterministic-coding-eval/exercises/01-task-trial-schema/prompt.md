# Task & Trial JSONL Contract with Prompt Hashing

Implement canonical Pydantic v2 models and JSONL loaders for coding evaluation tasks and trials.

## Expected Behavior

- `EvalTask` validates `{ task_id, prompt, entry_point, test_code, timeout_seconds > 0 }` with `extra="forbid"`.
- `EvalTrial` validates `{ task_id, trial_index >= 0, candidate_code, model_id, temperature >= 0.0 }` with `extra="forbid"`.
- `compute_prompt_hash(prompt)` normalizes `\r\n` to `\n` and returns the lowercase SHA-256 hex digest.
- `load_eval_suite(tasks_jsonl, trials_jsonl)` parses both files, validates that every trial maps to a known `task_id` and no `(task_id, trial_index)` repeats, and returns `(tasks_by_id, trials)`.
