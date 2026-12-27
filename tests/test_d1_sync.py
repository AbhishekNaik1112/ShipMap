"""Black-box acceptance and regression tests for D1 schema and bidirectional content sync."""

from __future__ import annotations

import json
import sqlite3
import subprocess
import sys
from contextlib import closing
from pathlib import Path
import shutil

import pytest
import yaml

REPO_ROOT = Path(__file__).resolve().parent.parent
CONTENT_DIR = REPO_ROOT / "content"
SCRIPTS_DIR = REPO_ROOT / "scripts"
MIGRATION_PATH = REPO_ROOT / "infra" / "d1" / "migrations" / "0001_shipmap_schema.sql"
SYNC_SCRIPT = SCRIPTS_DIR / "sync_d1_content.py"

if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

from sync_d1_content import _sql_literal, generate_sql_file  # noqa: E402
from validate_content import validate_content  # noqa: E402

EXPECTED_TABLES = {
    "tracks",
    "projects",
    "exercises",
    "concepts",
    "sources",
    "auth_users",
    "user_workspaces",
    "user_snapshots",
    "user_notes",
    "user_fsrs_cards",
    "user_discussions",
    "rate_limits",
}

EXPECTED_INDEXES = {
    "idx_tracks_sort",
    "idx_projects_track_sort",
    "idx_exercises_project_order",
    "idx_user_snapshots_lookup",
    "idx_user_notes_project",
    "idx_user_fsrs_due",
    "idx_user_discussions_ex",
    "idx_rate_limits_window",
}

EXPECTED_COUNTS = {
    "tracks": 10,
    "projects": 22,
    "exercises": 66,
    "concepts": 69,
    "sources": 69,
}

D1_ONLY_KEYS = {
    "layman_steps_json",
    "sort_order",
    "updated_at",
}

DIFFICULTY_TO_STAGE = {
    "foundation": "beginner",
    "intermediate": "intermediate",
    "advanced": "advanced",
}


def _run_sync(*args: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        [sys.executable, str(SYNC_SCRIPT), *args],
        cwd=REPO_ROOT,
        capture_output=True,
        text=True,
        check=False,
    )


def _open_db(db_path: Path, *, enable_fk: bool = True) -> sqlite3.Connection:
    conn = sqlite3.connect(db_path)
    if enable_fk:
        conn.execute("PRAGMA foreign_keys = ON;")
    return conn


def _table_counts(conn: sqlite3.Connection) -> dict[str, int]:
    return {
        table: conn.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0]
        for table in EXPECTED_COUNTS
    }


def _load_yaml(path: Path) -> dict:
    with path.open("r", encoding="utf-8") as fh:
        return yaml.safe_load(fh)


def test_schema_migration_creates_tables_indexes_and_enforces_foreign_keys(tmp_path: Path) -> None:
    assert MIGRATION_PATH.is_file(), f"Missing schema migration: {MIGRATION_PATH}"
    db_path = tmp_path / "fresh_schema.db"
    ddl = MIGRATION_PATH.read_text(encoding="utf-8")

    with closing(_open_db(db_path, enable_fk=False)) as conn:
        conn.executescript(ddl)
        fk_enabled = conn.execute("PRAGMA foreign_keys;").fetchone()[0]
        assert fk_enabled == 1, "Migration must enable PRAGMA foreign_keys = ON"

        tables = {
            row[0]
            for row in conn.execute(
                "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'"
            ).fetchall()
        }
        assert EXPECTED_TABLES.issubset(tables), f"Missing tables: {EXPECTED_TABLES - tables}"

        indexes = {
            row[0]
            for row in conn.execute(
                "SELECT name FROM sqlite_master WHERE type = 'index' AND name NOT LIKE 'sqlite_%'"
            ).fetchall()
        }
        assert EXPECTED_INDEXES.issubset(indexes), f"Missing indexes: {EXPECTED_INDEXES - indexes}"

        project_cols = {row[1] for row in conn.execute("PRAGMA table_info(projects)").fetchall()}
        assert {"stage", "plain_english_summary"}.issubset(project_cols)

        exercise_cols = {row[1] for row in conn.execute("PRAGMA table_info(exercises)").fetchall()}
        assert {"stage", "layman_steps_json", "starter_files_json", "test_files_json"}.issubset(
            exercise_cols
        )

        concept_cols = {row[1] for row in conn.execute("PRAGMA table_info(concepts)").fetchall()}
        assert "layman_steps_json" in concept_cols

        fsrs_cols = {row[1] for row in conn.execute("PRAGMA table_info(user_fsrs_cards)").fetchall()}
        assert {"last_rating", "state", "due_at"}.issubset(fsrs_cols)


def test_seed_sqlite_counts_stage_defaults_and_idempotency(tmp_path: Path) -> None:
    assert SYNC_SCRIPT.is_file(), f"Missing sync CLI: {SYNC_SCRIPT}"
    db_path = tmp_path / "seeded.db"

    res = _run_sync("--seed-sqlite", str(db_path))
    assert res.returncode == 0, f"--seed-sqlite failed:\n{res.stdout}\n{res.stderr}"

    with closing(_open_db(db_path)) as conn:
        assert _table_counts(conn) == EXPECTED_COUNTS

        project_rows = conn.execute("SELECT id, difficulty, stage FROM projects").fetchall()
        assert len(project_rows) == EXPECTED_COUNTS["projects"]
        project_stages: dict[str, str] = {}
        for pid, difficulty, stage in project_rows:
            assert stage in ("beginner", "intermediate", "advanced")
            orig_proj = _load_yaml(CONTENT_DIR / "projects" / pid / "project.yaml")
            expected_stage = orig_proj.get("stage", DIFFICULTY_TO_STAGE[difficulty])
            assert stage == expected_stage, (
                f"Project {pid} expected stage {expected_stage}, got {stage}"
            )
            project_stages[pid] = stage
        assert {"beginner", "intermediate", "advanced"}.issubset(set(project_stages.values()))

        exercise_rows = conn.execute(
            "SELECT id, project_id, stage, starter_files_json, test_files_json FROM exercises"
        ).fetchall()
        assert len(exercise_rows) == EXPECTED_COUNTS["exercises"]
        for ex_id, pid, stage, starter_json, test_json in exercise_rows:
            assert stage == project_stages[pid], (
                f"Exercise {ex_id} stage {stage} should match project {pid} stage {project_stages[pid]}"
            )
            for label, raw in (("starter", starter_json), ("tests", test_json)):
                items = json.loads(raw)
                assert isinstance(items, list) and len(items) >= 1, f"{ex_id} empty {label}"
                for entry in items:
                    rel = entry["path"]
                    assert isinstance(entry["content"], str)
                    assert not Path(rel).is_absolute() and ".." not in Path(rel).parts

    # Re-running --seed-sqlite on an already-seeded DB must be idempotent
    res2 = _run_sync("--seed-sqlite", str(db_path))
    assert res2.returncode == 0, f"Second --seed-sqlite failed:\n{res2.stdout}\n{res2.stderr}"
    with closing(_open_db(db_path)) as conn:
        assert _table_counts(conn) == EXPECTED_COUNTS


def test_sqlite_foreign_keys_and_check_constraints(tmp_path: Path) -> None:
    db_path = tmp_path / "constraints.db"
    res = _run_sync("--seed-sqlite", str(db_path))
    assert res.returncode == 0, f"--seed-sqlite failed:\n{res.stdout}\n{res.stderr}"

    ts = "2026-01-01T00:00:00Z"
    with closing(_open_db(db_path)) as conn:
        # 1. Invalid stage on projects
        with pytest.raises(sqlite3.IntegrityError):
            conn.execute(
                """
                INSERT INTO projects (
                  id, track_id, title, difficulty, stage, estimated_hours, runtime_tier,
                  stack_json, builds_on_json, first_pass, final_capstone,
                  read_and_investigate_json, overview_md, plain_english_summary,
                  license, sort_order, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    "bad-stage-proj",
                    "00-foundation",
                    "Bad Stage Project",
                    "intermediate",
                    "expert",
                    4,
                    "wasm",
                    "[]",
                    "[]",
                    "first pass",
                    "final capstone",
                    "[]",
                    "# Overview",
                    "",
                    "CC-BY-4.0",
                    99,
                    ts,
                ),
            )

        # 2. Invalid stage on exercises
        with pytest.raises(sqlite3.IntegrityError):
            conn.execute(
                """
                INSERT INTO exercises (
                  id, project_id, slug, title, order_num, stage, estimated_minutes,
                  runtime_tier, concepts_json, try_first_json, scope_guardrails_json,
                  verification_spec_json, starter_files_json, test_files_json,
                  prompt_md, layman_steps_json, license, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    "cli-http-task-runner/bad-stage-ex",
                    "cli-http-task-runner",
                    "bad-stage-ex",
                    "Bad Stage Exercise",
                    99,
                    "expert",
                    30,
                    "wasm",
                    "[]",
                    "[]",
                    "[]",
                    "{}",
                    "[]",
                    "[]",
                    "# Prompt",
                    "[]",
                    "CC-BY-4.0",
                    ts,
                ),
            )

        # 3. Invalid track_id FK on projects
        with pytest.raises(sqlite3.IntegrityError):
            conn.execute(
                """
                INSERT INTO projects (
                  id, track_id, title, difficulty, stage, estimated_hours, runtime_tier,
                  stack_json, builds_on_json, first_pass, final_capstone,
                  read_and_investigate_json, overview_md, plain_english_summary,
                  license, sort_order, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    "orphan-proj",
                    "99-nonexistent-track",
                    "Orphan Project",
                    "foundation",
                    "beginner",
                    4,
                    "wasm",
                    "[]",
                    "[]",
                    "first pass",
                    "final capstone",
                    "[]",
                    "# Overview",
                    "",
                    "CC-BY-4.0",
                    99,
                    ts,
                ),
            )

        # 4. Invalid project_id FK on exercises
        with pytest.raises(sqlite3.IntegrityError):
            conn.execute(
                """
                INSERT INTO exercises (
                  id, project_id, slug, title, order_num, stage, estimated_minutes,
                  runtime_tier, concepts_json, try_first_json, scope_guardrails_json,
                  verification_spec_json, starter_files_json, test_files_json,
                  prompt_md, layman_steps_json, license, updated_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    "missing-project/01-ex",
                    "missing-project",
                    "01-ex",
                    "Orphan Exercise",
                    1,
                    "beginner",
                    30,
                    "wasm",
                    "[]",
                    "[]",
                    "[]",
                    "{}",
                    "[]",
                    "[]",
                    "# Prompt",
                    "[]",
                    "CC-BY-4.0",
                    ts,
                ),
            )

        # 5. user_workspaces FK to auth_users
        with pytest.raises(sqlite3.IntegrityError):
            conn.execute(
                """
                INSERT INTO user_workspaces (user_sub, exercise_id, files_json, active_file_path, updated_at)
                VALUES (?, ?, ?, ?, ?)
                """,
                ("auth0|missing-user", "cli-http-task-runner/01-atomic-task-store", "{}", "task_store.py", 1000),
            )

        # Insert valid auth_users row to verify valid FK + FSRS last_rating CHECK + cascade
        conn.execute(
            """
            INSERT INTO auth_users (sub, email, name, picture, role, created_at, last_login_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            ("auth0|user-1", "learner@example.com", "Learner", None, "learner", ts, ts),
        )
        conn.execute(
            """
            INSERT INTO user_workspaces (user_sub, exercise_id, files_json, active_file_path, updated_at)
            VALUES (?, ?, ?, ?, ?)
            """,
            ("auth0|user-1", "cli-http-task-runner/01-atomic-task-store", "{}", "task_store.py", 1000),
        )

        # 6. user_fsrs_cards.last_rating rejects 5 (and 0), accepts 1..4 and NULL
        for bad_rating in (0, 5):
            with pytest.raises(sqlite3.IntegrityError):
                conn.execute(
                    """
                    INSERT INTO user_fsrs_cards (
                      user_sub, quiz_item_id, concept_id, last_rating, due_at, updated_at
                    ) VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    ("auth0|user-1", "quiz-bad", "atomic-file-writes", bad_rating, 2000, 1000),
                )

        conn.execute(
            """
            INSERT INTO user_fsrs_cards (
              user_sub, quiz_item_id, concept_id, last_rating, due_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?)
            """,
            ("auth0|user-1", "quiz-ok", "atomic-file-writes", 3, 2000, 1000),
        )

        # 7. Additional CHECK constraints + ON DELETE RESTRICT / CASCADE
        with pytest.raises(sqlite3.IntegrityError):
            conn.execute(
                "INSERT INTO auth_users (sub, role, created_at, last_login_at) VALUES (?, ?, ?, ?)",
                ("auth0|bad-role", "superadmin", ts, ts),
            )

        with pytest.raises(sqlite3.IntegrityError):
            conn.execute("DELETE FROM tracks WHERE id = ?", ("00-foundation",))

        conn.execute("DELETE FROM auth_users WHERE sub = ?", ("auth0|user-1",))
        assert conn.execute("SELECT COUNT(*) FROM user_workspaces WHERE user_sub = ?", ("auth0|user-1",)).fetchone()[0] == 0
        assert conn.execute("SELECT COUNT(*) FROM user_fsrs_cards WHERE user_sub = ?", ("auth0|user-1",)).fetchone()[0] == 0


def test_generate_sql_determinism_and_idempotent_execution(tmp_path: Path) -> None:
    sql1 = tmp_path / "seed1.sql"
    sql2 = tmp_path / "seed2.sql"
    sql_alt_ts = tmp_path / "seed_alt_ts.sql"

    res1 = _run_sync("--generate-sql", str(sql1), "--timestamp", "2026-01-01T00:00:00Z")
    res2 = _run_sync("--generate-sql", str(sql2), "--timestamp", "2026-01-01T00:00:00Z")
    assert res1.returncode == 0, f"--generate-sql failed:\n{res1.stdout}\n{res1.stderr}"
    assert res2.returncode == 0, f"--generate-sql (2) failed:\n{res2.stdout}\n{res2.stderr}"

    bytes1 = sql1.read_bytes()
    bytes2 = sql2.read_bytes()
    assert len(bytes1) > 0
    assert bytes1 == bytes2, "--generate-sql output must be byte-identical for fixed --timestamp"

    res3 = _run_sync("--generate-sql", str(sql_alt_ts), "--timestamp", "2026-02-02T00:00:00Z")
    assert res3.returncode == 0
    alt_text = sql_alt_ts.read_text(encoding="utf-8")
    assert "2026-02-02T00:00:00Z" in alt_text
    assert sql_alt_ts.read_bytes() != bytes1

    # Apply schema + execute generated SQL twice against the same SQLite DB
    db_path = tmp_path / "from_sql.db"
    ddl = MIGRATION_PATH.read_text(encoding="utf-8")
    seed_sql = sql1.read_text(encoding="utf-8")

    with closing(_open_db(db_path)) as conn:
        conn.executescript(ddl)
        conn.executescript(seed_sql)
        assert _table_counts(conn) == EXPECTED_COUNTS

        # Second execution against already-seeded DB must be idempotent
        conn.executescript(seed_sql)
        assert _table_counts(conn) == EXPECTED_COUNTS


def test_generate_sql_strips_nul_bytes_cleanly(tmp_path: Path) -> None:
    assert _sql_literal("abc\x00def") == "'abcdef'"
    assert "\x00" not in _sql_literal("a\x00b'c\x00")

    nul_content = tmp_path / "nul_content"
    shutil.copytree(CONTENT_DIR, nul_content)
    overview_path = nul_content / "projects" / "cli-http-task-runner" / "overview.md"
    overview_path.write_text(
        overview_path.read_text(encoding="utf-8") + "\n\nSanitized\x00text.\n",
        encoding="utf-8",
    )

    out_sql = tmp_path / "nul_safe.sql"
    generate_sql_file(nul_content, out_sql, "2026-01-01T00:00:00Z")
    sql_text = out_sql.read_text(encoding="utf-8")
    assert "\x00" not in sql_text

    db_path = tmp_path / "nul_safe.db"
    ddl = MIGRATION_PATH.read_text(encoding="utf-8")
    with closing(_open_db(db_path)) as conn:
        conn.executescript(ddl)
        conn.executescript(sql_text)
        assert _table_counts(conn) == EXPECTED_COUNTS


def test_export_content_roundtrip_passes_validate_content(tmp_path: Path) -> None:
    db_path = tmp_path / "roundtrip.db"
    exported_dir = tmp_path / "exported_content"

    seed_res = _run_sync("--seed-sqlite", str(db_path))
    assert seed_res.returncode == 0, f"--seed-sqlite failed:\n{seed_res.stdout}\n{seed_res.stderr}"

    exp_res = _run_sync("--export-content", str(db_path), "--out-dir", str(exported_dir))
    assert exp_res.returncode == 0, f"--export-content failed:\n{exp_res.stdout}\n{exp_res.stderr}"

    license_file = exported_dir / "LICENSE"
    assert license_file.is_file()
    assert "CC BY 4.0" in license_file.read_text(encoding="utf-8")

    books_file = exported_dir / "sources" / "books.yaml"
    assert books_file.is_file()
    books_data = _load_yaml(books_file)
    assert not (set(books_data) & D1_ONLY_KEYS)
    assert len(books_data["sources"]) == EXPECTED_COUNTS["sources"]
    for src in books_data["sources"]:
        assert not (set(src) & D1_ONLY_KEYS)

    track_files = sorted((exported_dir / "tracks").glob("*.yaml"))
    assert len(track_files) == EXPECTED_COUNTS["tracks"]
    for tf in track_files:
        exp_track = _load_yaml(tf)
        orig_track = _load_yaml(CONTENT_DIR / "tracks" / tf.name)
        assert not (set(exp_track) & D1_ONLY_KEYS), f"D1 keys leaked into {tf}"
        assert exp_track["projects"] == orig_track["projects"]

    concept_files = sorted((exported_dir / "concepts").glob("*.yaml"))
    assert len(concept_files) == EXPECTED_COUNTS["concepts"]
    for cf in concept_files:
        exp_concept = _load_yaml(cf)
        orig_concept = _load_yaml(CONTENT_DIR / "concepts" / cf.name)
        assert not (set(exp_concept) & D1_ONLY_KEYS), f"D1 keys leaked into {cf}"
        assert exp_concept.get("layman_steps") == orig_concept.get("layman_steps")

    project_dirs = sorted([p for p in (exported_dir / "projects").iterdir() if p.is_dir()])
    assert len(project_dirs) == EXPECTED_COUNTS["projects"]
    exported_exercise_count = 0
    for pdir in project_dirs:
        assert (pdir / "project.yaml").is_file()
        assert (pdir / "overview.md").is_file() and (pdir / "overview.md").read_text(encoding="utf-8").strip()

        exp_proj = _load_yaml(pdir / "project.yaml")
        orig_proj = _load_yaml(CONTENT_DIR / "projects" / pdir.name / "project.yaml")
        assert not (set(exp_proj) & D1_ONLY_KEYS), f"D1 keys leaked into {pdir / 'project.yaml'}"
        assert exp_proj["exercises"] == orig_proj["exercises"]
        assert exp_proj.get("stage") == orig_proj.get("stage")
        assert exp_proj.get("plain_english_summary") == orig_proj.get("plain_english_summary")

        for slug in exp_proj["exercises"]:
            exported_exercise_count += 1
            ex_dir = pdir / "exercises" / slug
            orig_ex_dir = CONTENT_DIR / "projects" / pdir.name / "exercises" / slug
            assert (ex_dir / "exercise.yaml").is_file()
            assert (ex_dir / "prompt.md").is_file() and (ex_dir / "prompt.md").read_text(encoding="utf-8").strip()

            exp_ex = _load_yaml(ex_dir / "exercise.yaml")
            orig_ex = _load_yaml(orig_ex_dir / "exercise.yaml")
            assert not (set(exp_ex) & D1_ONLY_KEYS), f"D1 keys leaked into {ex_dir / 'exercise.yaml'}"
            assert exp_ex.get("stage") == orig_ex.get("stage")
            assert exp_ex.get("layman_steps") == orig_ex.get("layman_steps")

            for rel in exp_ex["starter_files"]:
                assert (ex_dir / "starter" / rel).read_text(encoding="utf-8") == (
                    orig_ex_dir / "starter" / rel
                ).read_text(encoding="utf-8")
            for rel in exp_ex["test_files"]:
                assert (ex_dir / "tests" / rel).read_text(encoding="utf-8") == (
                    orig_ex_dir / "tests" / rel
                ).read_text(encoding="utf-8")

    assert exported_exercise_count == EXPECTED_COUNTS["exercises"]

    ok, errors, stats = validate_content(exported_dir, REPO_ROOT)
    assert ok, f"validate_content failed on exported content:\n" + "\n".join(errors)
    assert errors == []
    assert stats["tracks"] == EXPECTED_COUNTS["tracks"]
    assert stats["projects"] == EXPECTED_COUNTS["projects"]
    assert stats["exercises"] == EXPECTED_COUNTS["exercises"]
    assert stats["concepts"] == EXPECTED_COUNTS["concepts"]
    assert stats["sources"] == EXPECTED_COUNTS["sources"]

    cli_val = subprocess.run(
        [sys.executable, str(SCRIPTS_DIR / "validate_content.py"), "--content-dir", str(exported_dir)],
        cwd=REPO_ROOT,
        capture_output=True,
        text=True,
        check=False,
    )
    assert cli_val.returncode == 0, f"validate_content.py CLI failed:\n{cli_val.stdout}\n{cli_val.stderr}"
    assert "Content validation PASSED:" in cli_val.stdout
