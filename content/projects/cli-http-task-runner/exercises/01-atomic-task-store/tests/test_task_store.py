"""Contract tests for atomic JSON task store."""

from __future__ import annotations

import json
from pathlib import Path

import pytest

from task_store import add_task, load_store, main, save_store, transition_task


def test_atomic_save_roundtrip_and_no_temp_leaks(tmp_path: Path) -> None:
    store_path = tmp_path / "tasks.json"
    store = load_store(store_path)
    add_task(store, "t-1", "Sync webhooks")
    save_store(store_path, store)

    loaded = load_store(store_path)
    assert loaded["schema_version"] == 1
    assert len(loaded["tasks"]) == 1
    assert loaded["tasks"][0]["status"] == "pending"
    assert [p.name for p in tmp_path.iterdir()] == ["tasks.json"]


def test_failed_save_preserves_existing_file(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    store_path = tmp_path / "tasks.json"
    initial = {"schema_version": 1, "tasks": [{"id": "t-1", "title": "Keep me", "status": "pending", "attempts": 0}]}
    save_store(store_path, initial)

    def boom(*args, **kwargs):
        raise OSError("simulated disk error")

    monkeypatch.setattr("os.replace", boom)
    with pytest.raises(OSError):
        save_store(store_path, {"schema_version": 1, "tasks": []})

    assert json.loads(store_path.read_text(encoding="utf-8")) == initial
    assert [p.name for p in tmp_path.iterdir()] == ["tasks.json"]


def test_valid_and_invalid_state_transitions(tmp_path: Path) -> None:
    store = load_store(tmp_path / "tasks.json")
    add_task(store, "t-1", "Deploy check")
    assert transition_task(store, "t-1", "in_progress")["status"] == "in_progress"
    assert transition_task(store, "t-1", "done")["status"] == "done"

    with pytest.raises(ValueError):
        transition_task(store, "t-1", "pending")


def test_cli_exit_codes_and_streams(tmp_path: Path, capsys: pytest.CaptureFixture[str]) -> None:
    store_path = tmp_path / "tasks.json"
    assert main(["--store", str(store_path), "add", "--id", "t-1", "--title", "Ping"]) == 0
    out, err = capsys.readouterr()
    assert json.loads(out)["id"] == "t-1"
    assert err == ""

    assert main(["--store", str(store_path), "transition", "--id", "missing", "--status", "done"]) == 1
    _, err2 = capsys.readouterr()
    assert "error:" in err2
