"""Contract tests for deterministic repo file tree and context bundler."""

from __future__ import annotations

from pathlib import Path

import pytest

from repo_tree import format_context_bundle, select_repo_files


def _write(base: Path, rel: str, text: str) -> None:
    target = base / rel
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(text, encoding="utf-8")


def test_selects_sorted_posix_paths_and_prunes_ignored_entries(tmp_path: Path) -> None:
    _write(tmp_path, "src/z_last.py", "z = 1\n")
    _write(tmp_path, "src/a_first.py", "a = 1\n")
    _write(tmp_path, "README.md", "# Demo\n")
    _write(tmp_path, ".env", "SECRET=topsecret\n")
    _write(tmp_path, ".git/HEAD", "ref: refs/heads/main\n")
    _write(tmp_path, "node_modules/pkg/index.js", "module.exports = {};\n")
    _write(tmp_path, "src/__pycache__/a_first.cpython-311.pyc", "binary")

    bundle = select_repo_files(tmp_path)
    paths = [entry["path"] for entry in bundle["files"]]

    assert paths == ["README.md", "src/a_first.py", "src/z_last.py"]
    assert bundle["omitted_paths"] == []
    assert bundle["total_bytes"] == sum(entry["size_bytes"] for entry in bundle["files"])


def test_include_globs_and_custom_ignore_patterns(tmp_path: Path) -> None:
    _write(tmp_path, "src/app.py", "print('ok')\n")
    _write(tmp_path, "src/app_generated.py", "# generated\n")
    _write(tmp_path, "docs/guide.md", "guide\n")

    bundle = select_repo_files(
        tmp_path,
        include_globs=["src/*.py"],
        ignore_patterns=["*_generated.py"],
    )
    assert [f["path"] for f in bundle["files"]] == ["src/app.py"]


def test_enforces_max_bytes_budget_and_records_omitted_paths(tmp_path: Path) -> None:
    _write(tmp_path, "a.txt", "12345")
    _write(tmp_path, "b.txt", "1234567890")
    _write(tmp_path, "c.txt", "123")

    bundle = select_repo_files(tmp_path, max_bytes=9)
    assert [f["path"] for f in bundle["files"]] == ["a.txt", "c.txt"]
    assert bundle["total_bytes"] == 8
    assert bundle["omitted_paths"] == ["b.txt"]

    rendered = format_context_bundle(bundle)
    assert "=== FILE: a.txt (5 bytes) ===" in rendered
    assert "=== FILE: c.txt (3 bytes) ===" in rendered
    assert "b.txt" in rendered


def test_rejects_missing_root_and_negative_budget(tmp_path: Path) -> None:
    with pytest.raises(ValueError):
        select_repo_files(tmp_path / "does-not-exist")

    with pytest.raises(ValueError):
        select_repo_files(tmp_path, max_bytes=-1)
