"""Tests for coding eval task and trial schema contracts."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from eval_schema import compute_prompt_hash, load_eval_suite


def test_prompt_hash_normalizes_line_endings() -> None:
    assert compute_prompt_hash("def f():\r\n    return 1\r\n") == compute_prompt_hash(
        "def f():\n    return 1\n"
    )


def test_load_eval_suite_rejects_duplicate_and_orphan_trials(tmp_path: Path) -> None:
    tasks_path = tmp_path / "tasks.jsonl"
    trials_path = tmp_path / "trials.jsonl"

    tasks_path.write_text(
        json.dumps({
            "task_id": "t1",
            "prompt": "Write add(a, b)",
            "entry_point": "add",
            "test_code": "assert add(1, 2) == 3",
            "timeout_seconds": 2.0,
        }) + "\n",
        encoding="utf-8",
    )
    trials_path.write_text(
        "\n".join([
            json.dumps({"task_id": "t1", "trial_index": 0, "candidate_code": "def add(a,b): return a+b", "model_id": "m1", "temperature": 0.2}),
            json.dumps({"task_id": "t1", "trial_index": 0, "candidate_code": "def add(a,b): return a-b", "model_id": "m1", "temperature": 0.2}),
        ]) + "\n",
        encoding="utf-8",
    )

    with pytest.raises(ValueError):
        load_eval_suite(tasks_path, trials_path)
