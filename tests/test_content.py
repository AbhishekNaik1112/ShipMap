"""Black-box acceptance and adversarial regression tests for ShipMap curriculum content."""

from __future__ import annotations

import shutil
import subprocess
import sys
from pathlib import Path
from urllib.parse import urlparse

import pytest
import yaml

REPO_ROOT = Path(__file__).resolve().parent.parent
CONTENT_DIR = REPO_ROOT / "content"
SCRIPTS_DIR = REPO_ROOT / "scripts"
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

from content_models import is_valid_isbn  # noqa: E402
from validate_content import validate_content  # noqa: E402


def _copy_content(tmp_path: Path) -> Path:
    dest = tmp_path / "content"
    shutil.copytree(CONTENT_DIR, dest)
    return dest


def _load_yaml(path: Path) -> dict:
    with path.open("r", encoding="utf-8") as fh:
        return yaml.safe_load(fh)


def _dump_yaml(path: Path, data: dict) -> None:
    path.write_text(
        yaml.safe_dump(data, sort_keys=False, allow_unicode=True),
        encoding="utf-8",
    )


def test_validate_content_cli_passes_on_real_content() -> None:
    res = subprocess.run(
        [sys.executable, str(SCRIPTS_DIR / "validate_content.py")],
        cwd=REPO_ROOT,
        capture_output=True,
        text=True,
        check=False,
    )
    assert res.returncode == 0, f"validate_content.py failed:\n{res.stdout}\n{res.stderr}"
    assert "Content validation PASSED:" in res.stdout


def test_seed_inventory_completeness_and_metadata_tracks() -> None:
    tracks = {
        p.stem: _load_yaml(p)
        for p in sorted((CONTENT_DIR / "tracks").glob("*.yaml"))
    }
    expected_active = {
        "00-foundation": 2,
        "05-genai-engineering": 2,
        "06-ai-first-coding": 1,
        "07-benchmark-engineering": 2,
    }
    expected_metadata = {
        "01-core-sde",
        "02-frontend-engineering",
        "03-backend-engineering",
        "04-fullstack-engineering",
        "08-qa-sdet",
        "09-devops-sre",
    }

    assert set(tracks) == set(expected_active) | expected_metadata

    for tid, min_projects in expected_active.items():
        tr = tracks[tid]
        assert tr["status"] == "active"
        assert len(tr["projects"]) >= min_projects
        for pid in tr["projects"]:
            proj = _load_yaml(CONTENT_DIR / "projects" / pid / "project.yaml")
            assert proj["track_id"] == tid
            assert len(proj["exercises"]) >= 3, f"Project {pid} must have >= 3 exercises"

    for tid in expected_metadata:
        tr = tracks[tid]
        assert tr["status"] == "metadata_only"
        assert tr["projects"] == []
        assert len(tr["planned_projects"]) >= 1


def test_sources_registry_has_real_isbns_and_https_urls() -> None:
    books_data = _load_yaml(CONTENT_DIR / "sources" / "books.yaml")
    sources = books_data["sources"]
    assert len(sources) >= 20
    for src in sources:
        parsed = urlparse(src["url"])
        assert parsed.scheme == "https", f"Source {src['id']} URL must use https: {src['url']}"
        assert parsed.netloc
        if src["type"] == "book":
            assert src.get("isbn") and is_valid_isbn(src["isbn"]), (
                f"Book {src['id']} has invalid ISBN: {src.get('isbn')}"
            )
            assert src.get("publisher")


def test_rejects_project_builds_on_dag_cycle(tmp_path: Path) -> None:
    content = _copy_content(tmp_path)
    p1_path = content / "projects" / "cli-http-task-runner" / "project.yaml"
    p1 = _load_yaml(p1_path)
    # sql-expense-ledger already builds_on cli-http-task-runner
    p1["builds_on"] = ["sql-expense-ledger"]
    _dump_yaml(p1_path, p1)

    ok, errors, _ = validate_content(content, REPO_ROOT)
    assert not ok
    assert any("Project dependency cycle detected" in err for err in errors)


def test_rejects_track_builds_on_tracks_dag_cycle(tmp_path: Path) -> None:
    content = _copy_content(tmp_path)
    t05_path = content / "tracks" / "05-genai-engineering.yaml"
    t05 = _load_yaml(t05_path)
    # 06-ai-first-coding already builds_on_tracks 05-genai-engineering
    t05["builds_on_tracks"].append("06-ai-first-coding")
    _dump_yaml(t05_path, t05)

    ok, errors, _ = validate_content(content, REPO_ROOT)
    assert not ok
    assert any("Track dependency cycle detected" in err for err in errors)


def test_rejects_broken_concept_id(tmp_path: Path) -> None:
    content = _copy_content(tmp_path)
    ex_path = (
        content
        / "projects"
        / "cli-http-task-runner"
        / "exercises"
        / "01-atomic-task-store"
        / "exercise.yaml"
    )
    ex = _load_yaml(ex_path)
    ex["concepts"][0] = "nonexistent-concept-slug"
    _dump_yaml(ex_path, ex)

    ok, errors, _ = validate_content(content, REPO_ROOT)
    assert not ok
    assert any("unknown concept 'nonexistent-concept-slug'" in err for err in errors)


def test_rejects_broken_source_id(tmp_path: Path) -> None:
    content = _copy_content(tmp_path)
    concept_path = next((content / "concepts").glob("*.yaml"))
    concept = _load_yaml(concept_path)
    concept["sources"][0]["source_id"] = "missing-book-id"
    _dump_yaml(concept_path, concept)

    ok, errors, _ = validate_content(content, REPO_ROOT)
    assert not ok
    assert any("unknown source_id 'missing-book-id'" in err for err in errors)


def test_rejects_malformed_quiz_two_items_or_missing_misconception(tmp_path: Path) -> None:
    content = _copy_content(tmp_path)
    concept_path = next((content / "concepts").glob("*.yaml"))

    # Case 1: 2 quiz items instead of 3
    c_two = _load_yaml(concept_path)
    c_two["quiz"] = c_two["quiz"][:2]
    _dump_yaml(concept_path, c_two)
    ok, errors, _ = validate_content(content, REPO_ROOT)
    assert not ok
    assert any("quiz" in err.lower() for err in errors)

    # Case 2: 3 items but missing common_misconception
    content2 = _copy_content(tmp_path / "case2")
    concept_path2 = content2 / "concepts" / concept_path.name
    c_missing = _load_yaml(concept_path2)
    del c_missing["quiz"][0]["common_misconception"]
    _dump_yaml(concept_path2, c_missing)
    ok2, errors2, _ = validate_content(content2, REPO_ROOT)
    assert not ok2
    assert any("common_misconception" in err for err in errors2)


def test_rejects_invalid_python_starter_syntax(tmp_path: Path) -> None:
    content = _copy_content(tmp_path)
    starter_py = (
        content
        / "projects"
        / "cli-http-task-runner"
        / "exercises"
        / "01-atomic-task-store"
        / "starter"
        / "task_store.py"
    )
    starter_py.write_text("def broken(:\n    pass\n", encoding="utf-8")

    ok, errors, _ = validate_content(content, REPO_ROOT)
    assert not ok
    assert any("Python syntax error" in err for err in errors)


def test_rejects_invalid_typescript_starter_syntax(tmp_path: Path) -> None:
    content = _copy_content(tmp_path)
    ex_dir = (
        content
        / "projects"
        / "mcp-spec-to-pr-pipeline"
        / "exercises"
        / "01-mcp-repo-server"
    )
    ts_starter = ex_dir / "starter" / "bad_sample.ts"
    ts_starter.write_text("export function broken(a: string { return a }\n", encoding="utf-8")

    ex_yaml = ex_dir / "exercise.yaml"
    ex = _load_yaml(ex_yaml)
    ex["starter_files"].append("bad_sample.ts")
    _dump_yaml(ex_yaml, ex)

    ok, errors, _ = validate_content(content, REPO_ROOT)
    assert not ok
    assert any("TypeScript syntax check failed" in err for err in errors)


@pytest.mark.parametrize("marker", ["TBD", "lorem ipsum", "FIXME", "[placeholder]"])
def test_rejects_placeholder_text_in_prose(tmp_path: Path, marker: str) -> None:
    content = _copy_content(tmp_path)
    overview = content / "projects" / "cli-http-task-runner" / "overview.md"
    overview.write_text(
        overview.read_text(encoding="utf-8") + f"\n\nNotes: {marker}\n",
        encoding="utf-8",
    )

    ok, errors, _ = validate_content(content, REPO_ROOT)
    assert not ok
    assert any("Placeholder marker" in err for err in errors)


def test_accepts_legitimate_todo_task_status_and_rejects_os_kernel_scope_drift(
    tmp_path: Path,
) -> None:
    content = _copy_content(tmp_path)
    overview = content / "projects" / "cli-http-task-runner" / "overview.md"
    original = overview.read_text(encoding="utf-8")
    # Lowercase "todo" task status must NOT trigger placeholder rejection
    overview.write_text(
        original + '\n\nValid task statuses include `"todo"`, `"in_progress"`, and `"done"`.\n',
        encoding="utf-8",
    )
    ok, errors, _ = validate_content(content, REPO_ROOT)
    assert ok, f"Legitimate 'todo' status should be accepted, got: {errors}"

    # Low-level OS/kernel scope drift must be rejected
    overview.write_text(
        original + "\n\nNext we write a Linux kernel module and x86_64 assembly bootloader.\n",
        encoding="utf-8",
    )
    ok2, errors2, _ = validate_content(content, REPO_ROOT)
    assert not ok2
    assert any("Out-of-scope low-level topic" in err for err in errors2)
