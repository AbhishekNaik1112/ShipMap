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
        "01-core-sde": 2,
        "02-frontend-engineering": 2,
        "03-backend-engineering": 2,
        "04-fullstack-engineering": 2,
        "05-genai-engineering": 3,
        "06-ai-first-coding": 2,
        "07-benchmark-engineering": 3,
        "08-qa-sdet": 2,
        "09-devops-sre": 2,
    }

    assert set(tracks) == set(expected_active)

    for tid, min_projects in expected_active.items():
        tr = tracks[tid]
        assert tr["status"] == "active"
        assert tr["planned_projects"] == []
        assert len(tr["projects"]) >= min_projects
        for pid in tr["projects"]:
            proj = _load_yaml(CONTENT_DIR / "projects" / pid / "project.yaml")
            assert proj["track_id"] == tid
            assert len(proj["exercises"]) >= 3, f"Project {pid} must have >= 3 exercises"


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


def _create_minimal_batch_c_tree(root: Path) -> Path:
    """Create a self-contained valid Batch C content tree for unit testing."""
    cdir = root / "content"
    (cdir / "sources").mkdir(parents=True)
    (cdir / "concepts").mkdir(parents=True)
    (cdir / "tracks").mkdir(parents=True)
    (cdir / "projects").mkdir(parents=True)
    (cdir / "LICENSE").write_text(
        "Creative Commons Attribution 4.0 International (CC BY 4.0)\n",
        encoding="utf-8",
    )
    _dump_yaml(
        cdir / "sources" / "books.yaml",
        {
            "license": "CC-BY-4.0",
            "sources": [
                {
                    "id": "ddia-kleppmann",
                    "type": "book",
                    "title": "Designing Data-Intensive Applications",
                    "authors": ["Martin Kleppmann"],
                    "year": 2017,
                    "isbn": "978-1449373320",
                    "publisher": "O'Reilly Media",
                    "url": "https://dataintensive.net/",
                }
            ],
        },
    )

    for idx in range(1, 4):
        cid = f"sample-concept-{idx}"
        _dump_yaml(
            cdir / "concepts" / f"{cid}.yaml",
            {
                "id": cid,
                "title": f"Sample Concept {idx}",
                "license": "CC-BY-4.0",
                "definition": "A clear forty-plus character engineering concept definition for validation.",
                "layman_steps": [
                    {
                        "title": "Understand the everyday problem",
                        "explanation": "Keep work organized into clear steps before making permanent changes.",
                        "analogy": "Like writing a draft checklist before packing a suitcase.",
                    },
                    {
                        "title": "Verify before saving",
                        "explanation": "Check inputs early so invalid states never reach shared storage.",
                    },
                    {
                        "title": "Finish cleanly",
                        "explanation": "Record the outcome in one deterministic step with zero partial writes.",
                    },
                ],
                "tags": ["fundamentals"],
                "sources": [{"source_id": "ddia-kleppmann", "section": "Chapter 1"}],
                "quiz": [
                    {
                        "id": f"{cid}-q{q}",
                        "question": f"Sample quiz question {q} covering concept {idx} behavior?",
                        "expected_answer": f"Expected answer {q} explaining the verified invariant cleanly.",
                        "explanation": f"Explanation {q} detailing why this invariant holds under failures.",
                        "common_misconception": f"Common misconception {q} assuming shortcuts are always safe.",
                    }
                    for q in range(1, 4)
                ],
            },
        )

    _dump_yaml(
        cdir / "tracks" / "00-foundation.yaml",
        {
            "id": "00-foundation",
            "number": "00",
            "title": "Shared Foundation",
            "tagline": "Core software craftsmanship and reliable Python engineering.",
            "status": "active",
            "core_focus": ["Reliability"],
            "primary_stack": ["Python"],
            "builds_on_tracks": [],
            "projects": ["starter-alpha"],
            "planned_projects": [],
            "license": "CC-BY-4.0",
        },
    )
    _dump_yaml(
        cdir / "tracks" / "01-core-sde.yaml",
        {
            "id": "01-core-sde",
            "number": "01",
            "title": "Core Systems",
            "tagline": "Build resilient storage and rate-limiting systems in Python.",
            "status": "active",
            "core_focus": ["Caching"],
            "primary_stack": ["Python"],
            "builds_on_tracks": ["00-foundation"],
            "projects": ["starter-beta", "inter-gamma"],
            "planned_projects": [],
            "license": "CC-BY-4.0",
        },
    )

    def _write_project(pid: str, tid: str, difficulty: str, stage: str, builds_on: list[str]) -> None:
        pdir = cdir / "projects" / pid
        pdir.mkdir(parents=True)
        (pdir / "overview.md").write_text(f"# {pid}\n\nProject overview.\n", encoding="utf-8")
        ex_slugs = ["01-step-one", "02-step-two", "03-step-three"]
        _dump_yaml(
            pdir / "project.yaml",
            {
                "id": pid,
                "track_id": tid,
                "title": f"Project {pid}",
                "difficulty": difficulty,
                "stage": stage,
                "estimated_hours": 3,
                "runtime_tier": "wasm",
                "stack": ["Python"],
                "builds_on": builds_on,
                "plain_english_summary": "A plain-English summary explaining what this project builds and why it matters.",
                "first_pass": "Build the minimal core module with deterministic unit tests.",
                "final_capstone": "Extend the core module with edge-case recovery and reporting.",
                "read_and_investigate": [
                    {
                        "repo": "encode/httpx",
                        "url": "https://github.com/encode/httpx",
                        "target_paths": ["httpx/_exceptions.py"],
                        "focus_question": "How are recoverable errors separated from fatal errors?",
                    }
                ],
                "exercises": ex_slugs,
                "license": "CC-BY-4.0",
            },
        )
        for order, slug in enumerate(ex_slugs, start=1):
            edir = pdir / "exercises" / slug
            (edir / "starter").mkdir(parents=True)
            (edir / "tests").mkdir(parents=True)
            (edir / "prompt.md").write_text(f"# {slug}\n\nImplement the task.\n", encoding="utf-8")
            (edir / "starter" / "mod.py").write_text("def run() -> bool:\n    return True\n", encoding="utf-8")
            (edir / "tests" / "test_mod.py").write_text("def test_run() -> None:\n    assert True\n", encoding="utf-8")
            _dump_yaml(
                edir / "exercise.yaml",
                {
                    "id": f"{pid}/{slug}",
                    "slug": slug,
                    "title": f"Exercise {order}",
                    "order": order,
                    "stage": stage,
                    "estimated_minutes": 30,
                    "runtime_tier": "wasm",
                    "concepts": ["sample-concept-1", "sample-concept-2", "sample-concept-3"],
                    "layman_steps": [
                        {
                            "title": "Read the input cleanly",
                            "explanation": "Inspect incoming arguments and validate required fields first.",
                        },
                        {
                            "title": "Apply the core rule",
                            "explanation": "Run the main deterministic state transition without side effects.",
                        },
                        {
                            "title": "Return structured output",
                            "explanation": "Provide predictable results so callers and tests stay reliable.",
                        },
                    ],
                    "try_first": ["Run pytest on the starter suite first."],
                    "scope_guardrails": ["Keep changes inside mod.py."],
                    "verification_spec": {
                        "mode": "unit_tests",
                        "command": "pytest tests/test_mod.py -v",
                        "rubric": ["All unit tests pass cleanly."],
                    },
                    "starter_files": ["mod.py"],
                    "test_files": ["test_mod.py"],
                    "license": "CC-BY-4.0",
                },
            )

    _write_project("starter-alpha", "00-foundation", "foundation", "beginner", [])
    _write_project("starter-beta", "01-core-sde", "foundation", "beginner", [])
    _write_project("inter-gamma", "01-core-sde", "intermediate", "intermediate", ["starter-beta"])
    return cdir


def test_batch_c_schema_and_stage_dag_invariants(tmp_path: Path) -> None:
    # Baseline fixture passes
    base = _create_minimal_batch_c_tree(tmp_path / "ok")
    ok, errors, _ = validate_content(base, REPO_ROOT)
    assert ok, f"Expected minimal Batch C tree to pass, got: {errors}"

    # 1. Concept without analogy fails
    c_no_analogy = _create_minimal_batch_c_tree(tmp_path / "no_analogy")
    cp = c_no_analogy / "concepts" / "sample-concept-1.yaml"
    cdata = _load_yaml(cp)
    cdata["layman_steps"][0].pop("analogy", None)
    _dump_yaml(cp, cdata)
    ok1, errs1, _ = validate_content(c_no_analogy, REPO_ROOT)
    assert not ok1
    assert any("analogy" in e.lower() for e in errs1)

    # 2. Exercise stage mismatch with parent project fails
    c_ex_mismatch = _create_minimal_batch_c_tree(tmp_path / "ex_mismatch")
    ep = c_ex_mismatch / "projects" / "starter-beta" / "exercises" / "01-step-one" / "exercise.yaml"
    edata = _load_yaml(ep)
    edata["stage"] = "intermediate"
    _dump_yaml(ep, edata)
    ok2, errs2, _ = validate_content(c_ex_mismatch, REPO_ROOT)
    assert not ok2
    assert any("must match parent project" in e for e in errs2)

    # 3. Beginner project building on intermediate project violates DAG stage monotonicity
    c_mono = _create_minimal_batch_c_tree(tmp_path / "mono")
    pp = c_mono / "projects" / "starter-beta" / "project.yaml"
    pdata = _load_yaml(pp)
    pdata["builds_on"] = ["inter-gamma"]
    _dump_yaml(pp, pdata)
    ok3, errs3, _ = validate_content(c_mono, REPO_ROOT)
    assert not ok3
    assert any("cannot build on higher-stage project" in e or "must have builds_on: []" in e for e in errs3)

    # 4. Track listing intermediate before beginner fails ordering check
    c_order = _create_minimal_batch_c_tree(tmp_path / "order")
    tp = c_order / "tracks" / "01-core-sde.yaml"
    tdata = _load_yaml(tp)
    tdata["projects"] = ["inter-gamma", "starter-beta"]
    _dump_yaml(tp, tdata)
    ok4, errs4, _ = validate_content(c_order, REPO_ROOT)
    assert not ok4
    assert any("out of order" in e for e in errs4)

    # 5. Track with zero beginner projects fails
    c_no_beg = _create_minimal_batch_c_tree(tmp_path / "no_beg")
    pp_b = c_no_beg / "projects" / "starter-beta" / "project.yaml"
    pb = _load_yaml(pp_b)
    pb["stage"] = "intermediate"
    pb["difficulty"] = "intermediate"
    _dump_yaml(pp_b, pb)
    for slug in pb["exercises"]:
        ex_p = c_no_beg / "projects" / "starter-beta" / "exercises" / slug / "exercise.yaml"
        ex_d = _load_yaml(ex_p)
        ex_d["stage"] = "intermediate"
        _dump_yaml(ex_p, ex_d)
    ok5, errs5, _ = validate_content(c_no_beg, REPO_ROOT)
    assert not ok5
    assert any("must contain at least one 'beginner' project" in e for e in errs5)
