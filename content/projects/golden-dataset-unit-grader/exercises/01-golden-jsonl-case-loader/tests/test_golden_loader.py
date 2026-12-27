"""Contract tests for golden JSONL dataset loader."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from golden_loader import load_golden_cases, summarize_dataset


def _write_jsonl(path: Path, lines: list[str]) -> Path:
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")
    return path


def test_loads_valid_jsonl_including_falsy_non_none_values(tmp_path: Path) -> None:
    ds_path = _write_jsonl(
        tmp_path / "golden.jsonl",
        [
            json.dumps({"case_id": "c-1", "category": "math", "mode": "text", "input": "1+1", "expected": "2"}),
            "",
            json.dumps({"case_id": "c-2", "category": "flags", "mode": "json", "input": "ok?", "expected": False}),
            json.dumps({"case_id": "c-3", "category": "math", "mode": "json", "input": "0", "expected": 0}),
        ],
    )
    cases = load_golden_cases(ds_path)
    assert [c["case_id"] for c in cases] == ["c-1", "c-2", "c-3"]

    summary = summarize_dataset(cases)
    assert summary == {
        "total_cases": 3,
        "by_category": {"flags": 1, "math": 2},
        "by_mode": {"json": 2, "text": 1},
    }


def test_rejects_malformed_json_with_line_number(tmp_path: Path) -> None:
    ds_path = _write_jsonl(
        tmp_path / "bad.jsonl",
        [
            json.dumps({"case_id": "c-1", "category": "core", "mode": "text", "input": "a", "expected": "b"}),
            "{not-valid-json",
        ],
    )
    with pytest.raises(ValueError, match="Line 2"):
        load_golden_cases(ds_path)


def test_rejects_duplicate_case_ids_and_invalid_mode(tmp_path: Path) -> None:
    dup_path = _write_jsonl(
        tmp_path / "dup.jsonl",
        [
            json.dumps({"case_id": "c-1", "category": "core", "mode": "text", "input": "a", "expected": "b"}),
            json.dumps({"case_id": "c-1", "category": "core", "mode": "text", "input": "x", "expected": "y"}),
        ],
    )
    with pytest.raises(ValueError, match="Line 2"):
        load_golden_cases(dup_path)

    bad_mode = _write_jsonl(
        tmp_path / "mode.jsonl",
        [
            json.dumps({"case_id": "c-1", "category": "core", "mode": "regex", "input": "a", "expected": "b"}),
        ],
    )
    with pytest.raises(ValueError, match="Line 1"):
        load_golden_cases(bad_mode)


def test_rejects_empty_dataset(tmp_path: Path) -> None:
    empty_path = tmp_path / "empty.jsonl"
    empty_path.write_text("\n   \n", encoding="utf-8")
    with pytest.raises(ValueError):
        load_golden_cases(empty_path)
