"""Black-box acceptance and regression tests for the ShipMap Phase 3 FastAPI backend."""

from __future__ import annotations

import hashlib
import hmac
import math
import os
import shutil
import sqlite3
import subprocess
import sys
import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, AsyncIterator

import httpx
import pytest

REPO_ROOT = Path(__file__).resolve().parent.parent
APPS_API_DIR = REPO_ROOT / "apps" / "api"
FIXTURE_DB_PATH = REPO_ROOT / "dist" / "shipmap_local.db"

if str(APPS_API_DIR) not in sys.path:
    sys.path.insert(0, str(APPS_API_DIR))

DEFAULT_SECRET_KEY = "shipmap-test-secret-key-phase3-32bytes"
DEFAULT_CLI_SECRET = "shipmap-test-cli-receipt-secret-phase3"
SAMPLE_EXERCISE_ID = "cli-http-task-runner/01-atomic-task-store"
SAMPLE_EXERCISE_SHORT = "01-atomic-task-store"
SAMPLE_PROJECT_ID = "cli-http-task-runner"
SECOND_EXERCISE_ID = "sql-expense-ledger/01-normalized-ledger-schema"

_REAL_ASYNC_CLIENT_SEND = httpx.AsyncClient.send


def _run_alembic_upgrade(db_path: Path, extra_env: dict[str, str] | None = None) -> subprocess.CompletedProcess[str]:
    env = os.environ.copy()
    env["DATABASE_URL"] = f"sqlite+aiosqlite:///{db_path.as_posix()}"
    env["SECRET_KEY"] = DEFAULT_SECRET_KEY
    env["CLI_RECEIPT_SECRET"] = DEFAULT_CLI_SECRET
    env["SHIPMAP_SQLITE_PATH"] = str(FIXTURE_DB_PATH)
    env.pop("REDIS_URL", None)
    if extra_env:
        env.update(extra_env)
    return subprocess.run(
        [sys.executable, "-m", "alembic", "upgrade", "head"],
        cwd=APPS_API_DIR,
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )


@pytest.fixture(scope="session")
def migrated_template_db(tmp_path_factory: pytest.TempPathFactory) -> Path:
    """Run Alembic once per session to create a clean migrated SQLite template."""
    template_dir = tmp_path_factory.mktemp("shipmap_api_template")
    db_path = template_dir / "template.db"
    res = _run_alembic_upgrade(db_path)
    assert res.returncode == 0, f"Alembic upgrade head failed:\n{res.stdout}\n{res.stderr}"
    return db_path


def _load_fastapi_app() -> Any:
    import importlib

    app_main = importlib.import_module("app.main")
    create_app = getattr(app_main, "create_app", None)
    if callable(create_app):
        return create_app()
    return app_main.app


@asynccontextmanager
async def _open_api_client(
    db_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    *,
    env_overrides: dict[str, str | None] | None = None,
    template_db: Path | None = None,
) -> AsyncIterator[httpx.AsyncClient]:
    if template_db is not None and not db_path.exists():
        shutil.copy2(template_db, db_path)

    monkeypatch.setenv("DATABASE_URL", f"sqlite+aiosqlite:///{db_path.as_posix()}")
    monkeypatch.setenv("SECRET_KEY", DEFAULT_SECRET_KEY)
    monkeypatch.setenv("CLI_RECEIPT_SECRET", DEFAULT_CLI_SECRET)
    monkeypatch.setenv("SHIPMAP_SQLITE_PATH", str(FIXTURE_DB_PATH))
    monkeypatch.setenv("COOKIE_SECURE", "false")
    for var in (
        "REDIS_URL",
        "GITHUB_CLIENT_ID",
        "GITHUB_CLIENT_SECRET",
        "GITHUB_REDIRECT_URI",
        "SANDBOX_URL",
    ):
        monkeypatch.delenv(var, raising=False)

    if env_overrides:
        for key, val in env_overrides.items():
            if val is None:
                monkeypatch.delenv(key, raising=False)
            else:
                monkeypatch.setenv(key, val)

    app = _load_fastapi_app()
    lifespan_cm = (
        app.router.lifespan_context(app)
        if hasattr(app, "router") and hasattr(app.router, "lifespan_context")
        else None
    )
    if lifespan_cm is not None:
        async with lifespan_cm:
            async with httpx.AsyncClient(
                transport=httpx.ASGITransport(app=app),
                base_url="http://testserver",
            ) as client:
                setattr(client, "_shipmap_app", app)
                yield client
    else:
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app),
            base_url="http://testserver",
        ) as client:
            setattr(client, "_shipmap_app", app)
            yield client


async def _register_and_login(
    client: httpx.AsyncClient,
    username: str,
    password: str = "correct-horse-battery-staple",
) -> dict[str, Any]:
    resp = await client.post(
        "/api/v1/auth/register",
        json={"username": username, "password": password},
    )
    assert resp.status_code == 201, resp.text
    return resp.json()["user"]


def _sign_cli_receipt(
    *,
    receipt_id: str,
    exercise_id: str,
    passed: bool,
    exit_code: int,
    stdout_sha256: str,
    verified_at: datetime,
    secret: str = DEFAULT_CLI_SECRET,
) -> str:
    verified_iso_z = verified_at.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")
    canonical = (
        f"{receipt_id}|{exercise_id}|{1 if passed else 0}|"
        f"{exit_code}|{stdout_sha256}|{verified_iso_z}"
    )
    return hmac.new(secret.encode("utf-8"), canonical.encode("utf-8"), hashlib.sha256).hexdigest()


# ---------------------------------------------------------------------------
# 1. Alembic Migration & Schema Verification
# ---------------------------------------------------------------------------


def test_alembic_initial_migration_schema(tmp_path: Path) -> None:
    db_path = tmp_path / "fresh_schema.db"
    res = _run_alembic_upgrade(db_path)
    assert res.returncode == 0, f"alembic upgrade head failed:\n{res.stdout}\n{res.stderr}"
    assert db_path.exists()

    expected_tables: dict[str, set[str]] = {
        "users": {
            "id",
            "username",
            "password_hash",
            "github_id",
            "github_username",
            "created_at",
            "updated_at",
        },
        "user_progress": {
            "id",
            "user_id",
            "exercise_id",
            "status",
            "checked_rubric_indices",
            "last_duration_ms",
            "completed_at",
            "updated_at",
        },
        "user_workspaces": {
            "id",
            "user_id",
            "exercise_id",
            "files",
            "active_file_path",
            "updated_at",
        },
        "code_snapshots": {
            "id",
            "user_id",
            "exercise_id",
            "name",
            "files",
            "created_at",
        },
        "user_notes": {
            "id",
            "user_id",
            "exercise_id",
            "project_id",
            "markdown",
            "linked_projects_array",
            "updated_at",
        },
        "fsrs_review_cards": {
            "id",
            "user_id",
            "quiz_item_id",
            "concept_id",
            "state",
            "stability",
            "difficulty",
            "elapsed_days",
            "scheduled_days",
            "reps",
            "lapses",
            "last_review_at",
            "due_at",
            "updated_at",
        },
        "cli_submissions": {
            "id",
            "user_id",
            "exercise_id",
            "receipt_id",
            "passed",
            "duration_ms",
            "exit_code",
            "stdout_sha256",
            "signature",
            "verified_at",
            "created_at",
        },
        "discussions": {
            "id",
            "user_id",
            "exercise_slug",
            "title",
            "body",
            "is_solution_showcase",
            "upvote_count",
            "upvoter_user_ids",
            "created_at",
            "updated_at",
        },
    }

    with sqlite3.connect(db_path) as conn:
        tables = {
            row[0]
            for row in conn.execute(
                "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'"
            ).fetchall()
        }
        assert set(expected_tables).issubset(tables), f"Missing tables: {set(expected_tables) - tables}"

        for table, expected_cols in expected_tables.items():
            cols = {row[1] for row in conn.execute(f"PRAGMA table_info({table})").fetchall()}
            assert expected_cols.issubset(cols), f"{table} missing columns: {expected_cols - cols}"

        def _unique_column_sets(table: str) -> set[tuple[str, ...]]:
            uniques: set[tuple[str, ...]] = set()
            for idx in conn.execute(f"PRAGMA index_list({table})").fetchall():
                idx_name, is_unique = idx[1], idx[2]
                if is_unique:
                    idx_cols = tuple(
                        row[2]
                        for row in sorted(
                            conn.execute(f"PRAGMA index_info({idx_name})").fetchall(),
                            key=lambda r: r[0],
                        )
                    )
                    uniques.add(idx_cols)
            return uniques

        assert ("username",) in _unique_column_sets("users")
        assert ("github_id",) in _unique_column_sets("users")
        assert ("user_id", "exercise_id") in _unique_column_sets("user_progress")
        assert ("user_id", "exercise_id") in _unique_column_sets("user_workspaces")
        assert ("user_id", "exercise_id") in _unique_column_sets("user_notes")
        assert ("user_id", "quiz_item_id") in _unique_column_sets("fsrs_review_cards")
        assert ("receipt_id",) in _unique_column_sets("cli_submissions")


# ---------------------------------------------------------------------------
# 2. Health & Curriculum Endpoints
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_health_and_curriculum_endpoints(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    migrated_template_db: Path,
) -> None:
    db_path = tmp_path / "health_curriculum.db"
    async with _open_api_client(db_path, monkeypatch, template_db=migrated_template_db) as client:
        health = await client.get("/api/v1/health")
        assert health.status_code == 200
        hdata = health.json()
        assert hdata["status"] == "ok"
        assert hdata["service"] == "shipmap-api"
        assert hdata["database"] == "ok"
        assert hdata["cache_backend"] == "memory"
        assert hdata["github_oauth_configured"] is False
        assert hdata["sandbox_configured"] is False

        tracks_resp = await client.get("/api/v1/tracks")
        assert tracks_resp.status_code == 200
        tracks = tracks_resp.json()["tracks"]
        assert len(tracks) == 10
        assert any(t["id"] == "00-foundation" for t in tracks)

        track_detail = await client.get("/api/v1/tracks/00-foundation")
        assert track_detail.status_code == 200
        tdata = track_detail.json()
        assert tdata["track"]["id"] == "00-foundation"
        assert len(tdata["projects"]) >= 2
        for proj in tdata["projects"]:
            assert proj["stage"] in ("first_principles", "beginner", "intermediate", "advanced")
            assert isinstance(proj["plain_english_summary"], str)

        missing_track = await client.get("/api/v1/tracks/99-nonexistent")
        assert missing_track.status_code == 404

        for slug in (SAMPLE_EXERCISE_ID, SAMPLE_EXERCISE_SHORT):
            ex_resp = await client.get(f"/api/v1/exercises/{slug}")
            assert ex_resp.status_code == 200, ex_resp.text
            ex = ex_resp.json()
            assert ex["exercise"]["id"] == SAMPLE_EXERCISE_ID
            assert ex["exercise"]["stage"] in ("beginner", "intermediate", "advanced")
            assert isinstance(ex["exercise"]["layman_steps"], list)
            assert len(ex["concepts"]) >= 1
            for concept in ex["concepts"]:
                assert isinstance(concept["layman_steps"], list)
            assert len(ex["sources"]) >= 1
            assert "task_store.py" in ex["starter_files"]
            assert "test_task_store.py" in ex["test_files"]

        missing_ex = await client.get("/api/v1/exercises/nonexistent/01-missing")
        assert missing_ex.status_code == 404


# ---------------------------------------------------------------------------
# 3. Auth Security, Export, Deletion & GitHub OAuth Hooks
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_auth_security_export_and_cascade_deletion(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    migrated_template_db: Path,
) -> None:
    db_path = tmp_path / "auth_lifecycle.db"
    raw_password = "super-secret-password-42"

    async with _open_api_client(db_path, monkeypatch, template_db=migrated_template_db) as client:
        # Unauthenticated /me -> 401
        unauth = await client.get("/api/v1/auth/me")
        assert unauth.status_code == 401

        # Register -> 201 + Argon2id hash + HttpOnly SameSite=Lax signed cookie
        reg = await client.post(
            "/api/v1/auth/register",
            json={"username": "alice_dev", "password": raw_password},
        )
        assert reg.status_code == 201, reg.text
        user = reg.json()["user"]
        user_id = user["id"]
        assert user["username"] == "alice_dev"

        set_cookie = "; ".join(reg.headers.get_list("set-cookie"))
        assert "shipmap_session=" in set_cookie
        assert "httponly" in set_cookie.lower()
        assert "samesite=lax" in set_cookie.lower()

        # Verify password stored as Argon2id hash in SQLite, never plaintext
        with sqlite3.connect(db_path) as conn:
            row = conn.execute(
                "SELECT password_hash FROM users WHERE id = ?", (user_id,)
            ).fetchone()
            assert row is not None
            assert row[0].startswith("$argon2id$")
            assert raw_password not in row[0]

        # Duplicate username -> 409
        dup = await client.post(
            "/api/v1/auth/register",
            json={"username": "alice_dev", "password": raw_password},
        )
        assert dup.status_code == 409

        # Authenticated /me -> 200
        me = await client.get("/api/v1/auth/me")
        assert me.status_code == 200
        assert me.json()["user"]["id"] == user_id

        # Tampered cookie -> 401 using an isolated client so client.cookies stays intact
        cookie_val = client.cookies.get("shipmap_session")
        assert cookie_val
        tampered_val = cookie_val[:-4] + ("0000" if not cookie_val.endswith("0000") else "ffff")
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=getattr(client, "_shipmap_app")),
            base_url="http://testserver",
        ) as tampered_client:
            bad_me = await tampered_client.get(
                "/api/v1/auth/me",
                headers={"Cookie": f"shipmap_session={tampered_val}"},
            )
            assert bad_me.status_code == 401

        # Logout clears cookie and invalidates session
        logout = await client.post("/api/v1/auth/logout")
        assert logout.status_code == 200
        assert (await client.get("/api/v1/auth/me")).status_code == 401

        # Bad password -> 401; good password -> 200
        bad_login = await client.post(
            "/api/v1/auth/login",
            json={"username": "alice_dev", "password": "wrong-password"},
        )
        assert bad_login.status_code == 401

        good_login = await client.post(
            "/api/v1/auth/login",
            json={"username": "alice_dev", "password": raw_password},
        )
        assert good_login.status_code == 200
        assert good_login.json()["user"]["id"] == user_id

        # Populate all user-owned tables prior to export & cascade deletion
        now = datetime.now(timezone.utc)
        assert (
            await client.put(
                f"/api/v1/me/workspaces/{SAMPLE_EXERCISE_ID}",
                json={
                    "files": {"task_store.py": "# export check\n"},
                    "active_file_path": "task_store.py",
                    "updated_at": now.isoformat(),
                },
            )
        ).status_code == 200
        assert (
            await client.post(
                f"/api/v1/me/workspaces/{SAMPLE_EXERCISE_ID}/snapshots",
                json={"name": "ckpt-1", "files": {"task_store.py": "# snap\n"}},
            )
        ).status_code == 201
        assert (
            await client.put(
                f"/api/v1/me/progress/{SAMPLE_EXERCISE_ID}",
                json={"status": "in_progress", "checked_rubric_indices": [0]},
            )
        ).status_code == 200
        assert (
            await client.put(
                f"/api/v1/me/notes/{SAMPLE_EXERCISE_ID}",
                json={
                    "project_id": SAMPLE_PROJECT_ID,
                    "markdown": "Linked [[cli-http-task-runner]]",
                },
            )
        ).status_code == 200
        assert (
            await client.post(
                "/api/v1/me/review/atomic-file-writes:atomic-same-directory-temp",
                json={"rating": 3},
            )
        ).status_code == 200
        receipt_id = "rcpt-export-001"
        sha = "a" * 64
        sig = _sign_cli_receipt(
            receipt_id=receipt_id,
            exercise_id=SAMPLE_EXERCISE_ID,
            passed=True,
            exit_code=0,
            stdout_sha256=sha,
            verified_at=now,
        )
        assert (
            await client.post(
                "/api/v1/cli/verify",
                json={
                    "receipt_id": receipt_id,
                    "exercise_id": SAMPLE_EXERCISE_ID,
                    "passed": True,
                    "exit_code": 0,
                    "duration_ms": 120,
                    "stdout_sha256": sha,
                    "verified_at": now.isoformat(),
                    "signature": sig,
                },
            )
        ).status_code == 201
        assert (
            await client.post(
                f"/api/v1/exercises/{SAMPLE_EXERCISE_ID}/discussions",
                json={"title": "Atomic write question", "body": "Why fsync?", "is_solution_showcase": False},
            )
        ).status_code == 201

        # Export includes all user data
        export_resp = await client.get("/api/v1/auth/export")
        assert export_resp.status_code == 200
        edata = export_resp.json()
        assert edata["user"]["id"] == user_id
        assert len(edata["workspaces"]) == 1
        assert len(edata["snapshots"]) == 1
        assert len(edata["progress"]) == 1
        assert len(edata["notes"]) == 1
        assert len(edata["fsrs_cards"]) == 1
        assert len(edata["cli_submissions"]) == 1
        assert len(edata["discussions"]) == 1

        # Delete account -> cascades across all 8 tables & clears cookie
        del_resp = await client.delete("/api/v1/auth/account")
        assert del_resp.status_code == 200
        assert del_resp.json()["deleted"] is True
        assert del_resp.json()["user_id"] == user_id
        assert (await client.get("/api/v1/auth/me")).status_code == 401

        with sqlite3.connect(db_path) as conn:
            assert conn.execute("SELECT COUNT(*) FROM users WHERE id = ?", (user_id,)).fetchone()[0] == 0
            for child_table in (
                "user_progress",
                "user_workspaces",
                "code_snapshots",
                "user_notes",
                "fsrs_review_cards",
                "cli_submissions",
                "discussions",
            ):
                count = conn.execute(
                    f"SELECT COUNT(*) FROM {child_table} WHERE user_id = ?", (user_id,)
                ).fetchone()[0]
                assert count == 0, f"Expected cascade delete in {child_table}, found {count} rows"


@pytest.mark.asyncio
async def test_github_oauth_hooks_unconfigured_and_configured(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    migrated_template_db: Path,
) -> None:
    db_path = tmp_path / "oauth.db"

    # Unconfigured state -> /status configured=False, /login & /callback -> 503
    async with _open_api_client(db_path, monkeypatch, template_db=migrated_template_db) as client:
        status = await client.get("/api/v1/auth/github/status")
        assert status.status_code == 200
        assert status.json()["configured"] is False
        assert status.json()["login_url"] is None
        assert (await client.get("/api/v1/auth/github/login")).status_code == 503
        assert (await client.get("/api/v1/auth/github/callback?code=abc&state=xyz")).status_code == 503

    # Configured state with mocked outbound httpx responses & username collision disambiguation
    async def mock_send(
        self: httpx.AsyncClient, request: httpx.Request, *args: Any, **kwargs: Any
    ) -> httpx.Response:
        if request.url.host == "testserver":
            return await _REAL_ASYNC_CLIENT_SEND(self, request, *args, **kwargs)
        if request.url.host == "github.com" and request.url.path == "/login/oauth/access_token":
            return httpx.Response(200, json={"access_token": "gho_test_token"}, request=request)
        if request.url.host == "api.github.com" and request.url.path == "/user":
            return httpx.Response(200, json={"id": 4242, "login": "octocat"}, request=request)
        return httpx.Response(404, json={"error": "unexpected_url"}, request=request)

    monkeypatch.setattr(httpx.AsyncClient, "send", mock_send)

    env_cfg = {
        "GITHUB_CLIENT_ID": "gh-client-id",
        "GITHUB_CLIENT_SECRET": "gh-client-secret",
        "GITHUB_REDIRECT_URI": "http://testserver/api/v1/auth/github/callback",
    }
    async with _open_api_client(
        db_path, monkeypatch, env_overrides=env_cfg, template_db=migrated_template_db
    ) as client:
        # Pre-create a local user named "octocat" to test deterministic collision disambiguation
        await _register_and_login(client, "octocat")
        await client.post("/api/v1/auth/logout")

        status = await client.get("/api/v1/auth/github/status")
        assert status.status_code == 200
        assert status.json()["configured"] is True
        assert status.json()["login_url"] == "/api/v1/auth/github/login"

        login_redirect = await client.get("/api/v1/auth/github/login", follow_redirects=False)
        assert login_redirect.status_code == 307
        assert "github.com/login/oauth/authorize" in login_redirect.headers.get("location", "")

        login_json = await client.get("/api/v1/auth/github/login?mode=json")
        assert login_json.status_code == 200
        ldata = login_json.json()
        assert "github.com/login/oauth/authorize" in ldata["authorize_url"]
        assert "gh-client-id" in ldata["authorize_url"]
        state = ldata["state"]
        assert state

        # Invalid CSRF state -> 400
        bad_cb = await client.get("/api/v1/auth/github/callback?code=ok&state=invalid-csrf-state")
        assert bad_cb.status_code == 400

        # Valid CSRF state -> creates disambiguated user and sets session cookie
        good_cb = await client.get(f"/api/v1/auth/github/callback?code=ok&state={state}")
        assert good_cb.status_code == 200, good_cb.text
        gh_user = good_cb.json()["user"]
        assert gh_user["github_username"] == "octocat"
        assert gh_user["username"] != "octocat"
        assert "4242" in gh_user["username"]

        me = await client.get("/api/v1/auth/me")
        assert me.status_code == 200
        assert me.json()["user"]["id"] == gh_user["id"]


# ---------------------------------------------------------------------------
# 4. Workspaces (LWW), Snapshots (Idempotency) & Progress
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_workspaces_lww_snapshots_and_progress(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    migrated_template_db: Path,
) -> None:
    db_path = tmp_path / "workspaces_progress.db"
    async with _open_api_client(db_path, monkeypatch, template_db=migrated_template_db) as client:
        await _register_and_login(client, "ws_alice")

        # 404 before workspace saved; 404 on invalid exercise
        assert (await client.get(f"/api/v1/me/workspaces/{SAMPLE_EXERCISE_ID}")).status_code == 404
        assert (await client.get("/api/v1/me/workspaces/unknown/missing")).status_code == 404

        t1 = datetime(2026, 1, 1, 10, 0, 0, tzinfo=timezone.utc)
        t2 = datetime(2026, 1, 1, 11, 0, 0, tzinfo=timezone.utc)
        t3 = datetime(2026, 1, 1, 12, 0, 0, tzinfo=timezone.utc)

        # Initial write (t2) -> applied=True, conflict=False
        w1 = await client.put(
            f"/api/v1/me/workspaces/{SAMPLE_EXERCISE_ID}",
            json={
                "files": {"task_store.py": "# v2\n"},
                "active_file_path": "task_store.py",
                "updated_at": t2.isoformat(),
            },
        )
        assert w1.status_code == 200
        assert w1.json()["applied"] is True
        assert w1.json()["conflict"] is False

        # Stale write (t1 < t2) -> rejected with server_newer
        w_stale = await client.put(
            f"/api/v1/me/workspaces/{SAMPLE_EXERCISE_ID}",
            json={
                "files": {"task_store.py": "# stale v1\n"},
                "active_file_path": "task_store.py",
                "updated_at": t1.isoformat(),
            },
        )
        assert w_stale.status_code == 200
        ws_stale_json = w_stale.json()
        assert ws_stale_json["applied"] is False
        assert ws_stale_json["conflict"] is True
        assert ws_stale_json["conflict_reason"] == "server_newer"
        assert ws_stale_json["workspace"]["files"]["task_store.py"] == "# v2\n"

        # Client overwrote newer server (base_updated_at=t1 < t2, updated_at=t3 > t2)
        w_override = await client.put(
            f"/api/v1/me/workspaces/{SAMPLE_EXERCISE_ID}",
            json={
                "files": {"task_store.py": "# v3 override\n"},
                "active_file_path": "task_store.py",
                "updated_at": t3.isoformat(),
                "base_updated_at": t1.isoformat(),
            },
        )
        assert w_override.status_code == 200
        ws_ovr = w_override.json()
        assert ws_ovr["applied"] is True
        assert ws_ovr["conflict"] is True
        assert ws_ovr["conflict_reason"] == "client_overwrote_newer_server"
        assert ws_ovr["workspace"]["files"]["task_store.py"] == "# v3 override\n"

        # Snapshots: creation + idempotent replay + ordering + cross-user isolation
        s1 = await client.post(
            f"/api/v1/me/workspaces/{SAMPLE_EXERCISE_ID}/snapshots",
            json={
                "name": "v1",
                "files": {"task_store.py": "# snap 1\n"},
                "created_at": t1.isoformat(),
            },
        )
        assert s1.status_code == 201
        assert s1.json()["created"] is True
        snap1_id = s1.json()["snapshot"]["id"]

        s1_dup = await client.post(
            f"/api/v1/me/workspaces/{SAMPLE_EXERCISE_ID}/snapshots",
            json={
                "name": "v1",
                "files": {"task_store.py": "# snap 1\n"},
                "created_at": t1.isoformat(),
            },
        )
        assert s1_dup.status_code in (200, 201)
        assert s1_dup.json()["created"] is False
        assert s1_dup.json()["snapshot"]["id"] == snap1_id

        s2 = await client.post(
            f"/api/v1/me/workspaces/{SAMPLE_EXERCISE_ID}/snapshots",
            json={
                "name": "v2",
                "files": {"task_store.py": "# snap 2\n"},
                "created_at": t2.isoformat(),
            },
        )
        assert s2.status_code == 201

        list_snaps = await client.get(f"/api/v1/me/workspaces/{SAMPLE_EXERCISE_ID}/snapshots")
        assert list_snaps.status_code == 200
        snaps = list_snaps.json()["snapshots"]
        assert [s["name"] for s in snaps] == ["v2", "v1"]

        # Progress endpoints
        default_prog = await client.get(f"/api/v1/me/progress/{SAMPLE_EXERCISE_ID}")
        assert default_prog.status_code == 200
        assert default_prog.json()["status"] == "not_started"
        assert (await client.get("/api/v1/me/progress/bad/exercise")).status_code == 404

        put_prog = await client.put(
            f"/api/v1/me/progress/{SAMPLE_EXERCISE_ID}",
            json={
                "status": "self_verified",
                "checked_rubric_indices": [0, 1],
                "last_duration_ms": 450,
                "updated_at": t2.isoformat(),
            },
        )
        assert put_prog.status_code == 200
        assert put_prog.json()["applied"] is True
        assert put_prog.json()["progress"]["status"] == "self_verified"
        assert put_prog.json()["progress"]["checked_rubric_indices"] == [0, 1]

        all_prog = await client.get("/api/v1/me/progress")
        assert all_prog.status_code == 200
        assert len(all_prog.json()["progress"]) == 1

        # Cross-user snapshot delete -> 404; owner delete -> 200
        await client.post("/api/v1/auth/logout")
        await _register_and_login(client, "ws_bob")
        other_del = await client.delete(
            f"/api/v1/me/workspaces/{SAMPLE_EXERCISE_ID}/snapshots/{snap1_id}"
        )
        assert other_del.status_code == 404

        await client.post("/api/v1/auth/logout")
        await client.post(
            "/api/v1/auth/login",
            json={"username": "ws_alice", "password": "correct-horse-battery-staple"},
        )
        own_del = await client.delete(
            f"/api/v1/me/workspaces/{SAMPLE_EXERCISE_ID}/snapshots/{snap1_id}"
        )
        assert own_del.status_code == 200
        assert own_del.json()["deleted"] is True


# ---------------------------------------------------------------------------
# 5. Notes ([[project-slug]] Extraction & Search)
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_notes_wikilink_extraction_and_scoped_search(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    migrated_template_db: Path,
) -> None:
    db_path = tmp_path / "notes.db"
    async with _open_api_client(db_path, monkeypatch, template_db=migrated_template_db) as client:
        await _register_and_login(client, "notes_alice")

        put_note = await client.put(
            f"/api/v1/me/notes/{SAMPLE_EXERCISE_ID}",
            json={
                "project_id": SAMPLE_PROJECT_ID,
                "markdown": (
                    "Compare [[cli-http-task-runner]] and "
                    "[[cli-http-task-runner/01-atomic-task-store]] and "
                    "[[sql-expense-ledger]] and ignore [[nonexistent-project-slug]]."
                ),
            },
        )
        assert put_note.status_code == 200, put_note.text
        note = put_note.json()["note"]
        assert note["linked_projects_array"] == [
            "cli-http-task-runner",
            "sql-expense-ledger",
        ]

        # GET note returns persisted markdown & linked_projects_array
        get_note = await client.get(f"/api/v1/me/notes/{SAMPLE_EXERCISE_ID}")
        assert get_note.status_code == 200
        assert get_note.json()["linked_projects_array"] == [
            "cli-http-task-runner",
            "sql-expense-ledger",
        ]

        # Single-project note extraction check
        proj_note = await client.put(
            f"/api/v1/me/notes/__project__:{SAMPLE_PROJECT_ID}",
            json={
                "project_id": SAMPLE_PROJECT_ID,
                "markdown": "Refs [[cli-http-task-runner]] & [[cli-http-task-runner/01-atomic-task-store]]",
            },
        )
        assert proj_note.status_code == 200
        assert proj_note.json()["note"]["linked_projects_array"] == ["cli-http-task-runner"]

        # Invalid note target -> 404; mismatched project_id -> 400
        assert (
            await client.get("/api/v1/me/notes/unknown/exercise")
        ).status_code == 404
        assert (
            await client.put(
                f"/api/v1/me/notes/{SAMPLE_EXERCISE_ID}",
                json={"project_id": "sql-expense-ledger", "markdown": "mismatch"},
            )
        ).status_code == 400

        # Search matches markdown, exercise_id, or linked_projects_array
        for query in ("nonexistent-project-slug", "01-atomic-task-store", "sql-expense-ledger"):
            res = await client.get(f"/api/v1/me/notes/search?q={query}")
            assert res.status_code == 200
            assert len(res.json()["results"]) >= 1

        # Second user cannot see notes_alice's notes
        await client.post("/api/v1/auth/logout")
        await _register_and_login(client, "notes_bob")
        bob_search = await client.get("/api/v1/me/notes/search?q=sql-expense-ledger")
        assert bob_search.status_code == 200
        assert bob_search.json()["results"] == []


# ---------------------------------------------------------------------------
# 6. FSRS-4.5 Math, Queue & Bulk/Single Sync
# ---------------------------------------------------------------------------


def _expected_fsrs_new_step(rating: int) -> tuple[str, float, float, int]:
    w = [0.4, 0.6, 2.4, 5.8, 4.93, 0.94, 0.86, 0.01, 1.49, 0.14, 0.94, 2.18, 0.05, 0.34, 1.26, 0.29, 2.61]
    factor = 19.0 / 81.0
    decay = -0.5
    s = w[rating - 1]
    d = min(10.0, max(1.0, w[4] - w[5] * (rating - 3)))
    if rating in (1, 2, 3):
        return ("learning", s, d, 0)
    raw_interval = (s / factor) * ((0.9 ** (1.0 / decay)) - 1.0)
    days = min(36500, max(1, int(raw_interval + 0.5)))
    return ("review", s, d, days)


@pytest.mark.asyncio
@pytest.mark.parametrize("rating", [1, 2, 3, 4])
async def test_fsrs_deterministic_new_card_ratings(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    migrated_template_db: Path,
    rating: int,
) -> None:
    db_path = tmp_path / f"fsrs_r{rating}.db"
    async with _open_api_client(db_path, monkeypatch, template_db=migrated_template_db) as client:
        await _register_and_login(client, f"fsrs_user_{rating}")
        resp = await client.post(
            "/api/v1/me/review/atomic-file-writes:atomic-same-directory-temp",
            json={"rating": rating},
        )
        assert resp.status_code == 200, resp.text
        card = resp.json()["card"]
        exp_state, exp_s, exp_d, exp_days = _expected_fsrs_new_step(rating)
        assert card["state"] == exp_state
        assert card["stability"] == pytest.approx(exp_s, rel=1e-6)
        assert card["difficulty"] == pytest.approx(exp_d, rel=1e-6)
        assert card["scheduled_days"] == exp_days
        assert card["reps"] == 1
        assert card["lapses"] == 0
        previews = resp.json()["previews"]
        assert set(previews.keys()) == {"1", "2", "3", "4"}


@pytest.mark.asyncio
async def test_fsrs_queue_lapse_and_sync(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    migrated_template_db: Path,
) -> None:
    from app.services.curriculum import get_curriculum_store

    total_cards = len(get_curriculum_store().quiz_cards)
    db_path = tmp_path / "fsrs_queue_sync.db"
    async with _open_api_client(db_path, monkeypatch, template_db=migrated_template_db) as client:
        await _register_and_login(client, "fsrs_sync_user")

        # Global queue -> dynamic total cards (concepts * 3); scoped concept -> 3 cards; unknown concept -> 404
        q_all = await client.get("/api/v1/me/review/queue?limit=20")
        assert q_all.status_code == 200
        assert q_all.json()["total_cards"] == total_cards
        assert q_all.json()["new_count"] == total_cards
        assert len(q_all.json()["items"]) == 20

        q_500 = await client.get("/api/v1/me/review/queue?limit=500")
        assert q_500.status_code == 200
        assert len(q_500.json()["items"]) == min(total_cards, 500)

        q_501 = await client.get("/api/v1/me/review/queue?limit=501")
        assert q_501.status_code == 422

        q_concept = await client.get("/api/v1/me/review/queue?concept_id=atomic-file-writes")
        assert q_concept.status_code == 200
        assert q_concept.json()["total_cards"] == 3
        assert len(q_concept.json()["items"]) == 3

        assert (await client.get("/api/v1/me/review/queue?concept_id=missing-concept")).status_code == 404
        assert (await client.post("/api/v1/me/review/nonexistent-quiz", json={"rating": 3})).status_code == 404

        # Bare quiz_id works and normalizes to <concept_id>:<quiz_id>; Easy -> review -> Again -> relearning lapse
        r_easy = await client.post("/api/v1/me/review/atomic-flush-fsync", json={"rating": 4})
        assert r_easy.status_code == 200
        c1 = r_easy.json()["card"]
        assert c1["quiz_item_id"] == "atomic-file-writes:atomic-flush-fsync"
        assert c1["state"] == "review"
        assert c1["lapses"] == 0

        r_lapse = await client.post(
            "/api/v1/me/review/atomic-file-writes:atomic-flush-fsync",
            json={"rating": 1},
        )
        assert r_lapse.status_code == 200
        c2 = r_lapse.json()["card"]
        assert c2["state"] == "relearning"
        assert c2["lapses"] == 1
        assert c2["reps"] == 2
        assert c2["scheduled_days"] == 0

        # Bulk LWW sync & single PUT sync without replaying ratings
        future_ts = datetime.now(timezone.utc) + timedelta(minutes=5)
        past_ts = datetime.now(timezone.utc) - timedelta(days=1)

        bulk = await client.post(
            "/api/v1/me/review/sync",
            json={
                "cards": [
                    {
                        "quiz_item_id": "atomic-schema-versioning",
                        "state": "review",
                        "stability": 12.5,
                        "difficulty": 4.2,
                        "elapsed_days": 3,
                        "scheduled_days": 12,
                        "reps": 4,
                        "lapses": 0,
                        "last_review_at": past_ts.isoformat(),
                        "due_at": (future_ts + timedelta(days=12)).isoformat(),
                        "updated_at": future_ts.isoformat(),
                    },
                    {
                        "quiz_item_id": "atomic-file-writes:atomic-flush-fsync",
                        "state": "new",
                        "stability": 0.0,
                        "difficulty": 0.0,
                        "elapsed_days": 0,
                        "scheduled_days": 0,
                        "reps": 0,
                        "lapses": 0,
                        "last_review_at": None,
                        "due_at": past_ts.isoformat(),
                        "updated_at": past_ts.isoformat(),
                    },
                ]
            },
        )
        assert bulk.status_code == 200, bulk.text
        bdata = bulk.json()
        assert bdata["applied_count"] == 1
        assert bdata["conflict_count"] == 1

        single_put = await client.put(
            "/api/v1/me/review/atomic-schema-versioning",
            json={
                "quiz_item_id": "atomic-file-writes:atomic-schema-versioning",
                "state": "review",
                "stability": 14.0,
                "difficulty": 4.1,
                "elapsed_days": 4,
                "scheduled_days": 14,
                "reps": 5,
                "lapses": 0,
                "last_review_at": past_ts.isoformat(),
                "due_at": (future_ts + timedelta(days=14)).isoformat(),
                "updated_at": (future_ts + timedelta(seconds=30)).isoformat(),
            },
        )
        assert single_put.status_code == 200
        assert single_put.json()["applied"] is True
        assert single_put.json()["card"]["reps"] == 5


# ---------------------------------------------------------------------------
# 7. Sandbox Proxy & Sliding-Window Rate Limit (20 runs/min)
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_sandbox_rate_limit_and_proxy(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    migrated_template_db: Path,
) -> None:
    db_path = tmp_path / "sandbox.db"
    payload = {
        "exercise_id": SAMPLE_EXERCISE_ID,
        "files": {"task_store.py": "print('ok')\n"},
        "language": "python",
        "timeout_seconds": 5,
    }

    # Unconfigured SANDBOX_URL: 20 runs return 503; 21st returns 429 + Retry-After
    async with _open_api_client(db_path, monkeypatch, template_db=migrated_template_db) as client:
        await _register_and_login(client, f"rl_user_{uuid.uuid4().hex[:8]}")

        for i in range(20):
            r = await client.post("/api/v1/execute/run", json=payload)
            assert r.status_code == 503, f"Run #{i + 1} expected 503, got {r.status_code}: {r.text}"

        r21 = await client.post("/api/v1/execute/run", json=payload)
        assert r21.status_code == 429
        assert "retry-after" in {k.lower() for k in r21.headers.keys()}

        # Separate user has an independent bucket
        await client.post("/api/v1/auth/logout")
        await _register_and_login(client, f"rl_other_{uuid.uuid4().hex[:8]}")
        assert (await client.post("/api/v1/execute/run", json=payload)).status_code == 503
        bad_ex = dict(payload, exercise_id="nonexistent/01-missing")
        assert (await client.post("/api/v1/execute/run", json=bad_ex)).status_code == 404

    # Configured SANDBOX_URL: proxies cleanly via httpx
    async def mock_sandbox_send(
        self: httpx.AsyncClient, request: httpx.Request, *args: Any, **kwargs: Any
    ) -> httpx.Response:
        if request.url.host == "testserver":
            return await _REAL_ASYNC_CLIENT_SEND(self, request, *args, **kwargs)
        if request.url.host == "sandbox.local" and request.url.path == "/run":
            return httpx.Response(
                200,
                json={"passed": True, "exit_code": 0, "stdout": "3 passed in 0.12s", "stderr": ""},
                request=request,
            )
        return httpx.Response(500, json={"error": "unexpected_host"}, request=request)

    monkeypatch.setattr(httpx.AsyncClient, "send", mock_sandbox_send)

    async with _open_api_client(
        db_path,
        monkeypatch,
        env_overrides={"SANDBOX_URL": "http://sandbox.local"},
        template_db=migrated_template_db,
    ) as client:
        await _register_and_login(client, f"proxy_user_{uuid.uuid4().hex[:8]}")
        proxied = await client.post("/api/v1/execute/run", json=payload)
        assert proxied.status_code == 200, proxied.text
        pdata = proxied.json()
        assert pdata["passed"] is True
        assert pdata["exit_code"] == 0
        assert "3 passed" in pdata["stdout"]


# ---------------------------------------------------------------------------
# 8. CLI Receipt Verification (HMAC-SHA256)
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_cli_receipt_verification(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    migrated_template_db: Path,
) -> None:
    db_path = tmp_path / "cli_verify.db"
    async with _open_api_client(db_path, monkeypatch, template_db=migrated_template_db) as client:
        await _register_and_login(client, "cli_user")
        now = datetime.now(timezone.utc)
        sha = hashlib.sha256(b"3 passed").hexdigest()

        # Valid passed=True receipt -> 201 + progress becomes "passed"
        sig1 = _sign_cli_receipt(
            receipt_id="rcpt-pass-1",
            exercise_id=SAMPLE_EXERCISE_ID,
            passed=True,
            exit_code=0,
            stdout_sha256=sha,
            verified_at=now,
        )
        ok_resp = await client.post(
            "/api/v1/cli/verify",
            json={
                "receipt_id": "rcpt-pass-1",
                "exercise_id": SAMPLE_EXERCISE_ID,
                "passed": True,
                "exit_code": 0,
                "duration_ms": 230,
                "stdout_sha256": sha,
                "verified_at": now.isoformat(),
                "signature": sig1,
            },
        )
        assert ok_resp.status_code == 201, ok_resp.text
        assert ok_resp.json()["progress"]["status"] == "passed"
        assert ok_resp.json()["submission"]["receipt_id"] == "rcpt-pass-1"

        # Duplicate receipt_id -> 409
        dup_resp = await client.post(
            "/api/v1/cli/verify",
            json={
                "receipt_id": "rcpt-pass-1",
                "exercise_id": SAMPLE_EXERCISE_ID,
                "passed": True,
                "exit_code": 0,
                "duration_ms": 230,
                "stdout_sha256": sha,
                "verified_at": now.isoformat(),
                "signature": sig1,
            },
        )
        assert dup_resp.status_code == 409

        # Valid passed=False receipt -> 201 + progress becomes "in_progress"
        sig2 = _sign_cli_receipt(
            receipt_id="rcpt-fail-2",
            exercise_id=SECOND_EXERCISE_ID,
            passed=False,
            exit_code=1,
            stdout_sha256=sha,
            verified_at=now,
        )
        fail_resp = await client.post(
            "/api/v1/cli/verify",
            json={
                "receipt_id": "rcpt-fail-2",
                "exercise_id": SECOND_EXERCISE_ID,
                "passed": False,
                "exit_code": 1,
                "duration_ms": 180,
                "stdout_sha256": sha,
                "verified_at": now.isoformat(),
                "signature": sig2,
            },
        )
        assert fail_resp.status_code == 201
        assert fail_resp.json()["progress"]["status"] == "in_progress"

        # Tampered signature / payload -> 403
        tampered = await client.post(
            "/api/v1/cli/verify",
            json={
                "receipt_id": "rcpt-tamper-3",
                "exercise_id": SAMPLE_EXERCISE_ID,
                "passed": True,
                "exit_code": 0,
                "duration_ms": 100,
                "stdout_sha256": sha,
                "verified_at": now.isoformat(),
                "signature": "0" * 64,
            },
        )
        assert tampered.status_code == 403

        # Invalid exercise -> 404
        missing_ex = await client.post(
            "/api/v1/cli/verify",
            json={
                "receipt_id": "rcpt-missing-4",
                "exercise_id": "nonexistent/01-missing",
                "passed": True,
                "exit_code": 0,
                "duration_ms": 100,
                "stdout_sha256": sha,
                "verified_at": now.isoformat(),
                "signature": sig1,
            },
        )
        assert missing_ex.status_code == 404


# ---------------------------------------------------------------------------
# 9. Discussions & Idempotent Upvote Toggles
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_discussions_showcase_verified_and_upvotes(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    migrated_template_db: Path,
) -> None:
    db_path = tmp_path / "discussions.db"
    async with _open_api_client(db_path, monkeypatch, template_db=migrated_template_db) as client:
        await _register_and_login(client, "disc_alice")

        # Post Q&A before passing -> author_verified=False
        q_resp = await client.post(
            f"/api/v1/exercises/{SAMPLE_EXERCISE_ID}/discussions",
            json={
                "title": "Temp file naming on Windows",
                "body": "Use NamedTemporaryFile(delete=False) in the same directory.",
                "is_solution_showcase": False,
            },
        )
        assert q_resp.status_code == 201, q_resp.text
        q_post = q_resp.json()["discussion"]
        assert q_post["author_verified"] is False
        assert q_post["is_solution_showcase"] is False

        # Mark exercise passed -> subsequent showcase post has author_verified=True
        await client.put(
            f"/api/v1/me/progress/{SAMPLE_EXERCISE_ID}",
            json={"status": "passed", "checked_rubric_indices": [0, 1, 2]},
        )
        s_resp = await client.post(
            f"/api/v1/exercises/{SAMPLE_EXERCISE_ID}/discussions",
            json={
                "title": "Clean os.replace implementation",
                "body": "Flushes and fsyncs before closing and replacing.",
                "is_solution_showcase": True,
            },
        )
        assert s_resp.status_code == 201
        s_post = s_resp.json()["discussion"]
        assert s_post["author_verified"] is True
        assert s_post["is_solution_showcase"] is True

        # Upvote showcase post -> upvote_count=1, upvoted=True; second click toggles back to 0
        up1 = await client.post(f"/api/v1/discussions/{s_post['id']}/upvote")
        assert up1.status_code == 200
        assert up1.json()["upvoted"] is True
        assert up1.json()["discussion"]["upvote_count"] == 1
        assert up1.json()["discussion"]["viewer_has_upvoted"] is True

        up2 = await client.post(f"/api/v1/discussions/{s_post['id']}/upvote")
        assert up2.status_code == 200
        assert up2.json()["upvoted"] is False
        assert up2.json()["discussion"]["upvote_count"] == 0

        # Re-upvote as disc_alice and add disc_bob upvote -> showcase ranks first
        await client.post(f"/api/v1/discussions/{s_post['id']}/upvote")
        await client.post("/api/v1/auth/logout")
        await _register_and_login(client, "disc_bob")
        up_bob = await client.post(f"/api/v1/discussions/{s_post['id']}/upvote")
        assert up_bob.status_code == 200
        assert up_bob.json()["discussion"]["upvote_count"] == 2
        assert up_bob.json()["discussion"]["viewer_has_upvoted"] is True

        # List all discussions -> sorted by upvote_count desc
        all_list = await client.get(f"/api/v1/exercises/{SAMPLE_EXERCISE_ID}/discussions")
        assert all_list.status_code == 200
        items = all_list.json()["discussions"]
        assert [d["id"] for d in items] == [s_post["id"], q_post["id"]]
        assert items[0]["viewer_has_upvoted"] is True
        assert items[1]["viewer_has_upvoted"] is False

        # ?showcase_only=true filters out Q&A
        showcase_list = await client.get(
            f"/api/v1/exercises/{SAMPLE_EXERCISE_ID}/discussions?showcase_only=true"
        )
        assert showcase_list.status_code == 200
        assert [d["id"] for d in showcase_list.json()["discussions"]] == [s_post["id"]]

        # Anonymous viewer sees viewer_has_upvoted=False
        await client.post("/api/v1/auth/logout")
        anon_list = await client.get(f"/api/v1/exercises/{SAMPLE_EXERCISE_ID}/discussions")
        assert anon_list.status_code == 200
        assert all(d["viewer_has_upvoted"] is False for d in anon_list.json()["discussions"])


# ---------------------------------------------------------------------------
# 10. Adversarial Concurrency & Edge-Case Regression Probes (Gate 2)
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_concurrent_discussion_upvotes_no_lost_updates(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    migrated_template_db: Path,
) -> None:
    import asyncio

    db_path = tmp_path / "concurrent_upvotes.db"
    async with _open_api_client(db_path, monkeypatch, template_db=migrated_template_db) as author_client:
        await _register_and_login(author_client, "disc_conc_author")
        created = await author_client.post(
            f"/api/v1/exercises/{SAMPLE_EXERCISE_ID}/discussions",
            json={
                "title": "Concurrent upvote target",
                "body": "Testing parallel upvote toggles from multiple distinct users.",
                "is_solution_showcase": False,
            },
        )
        assert created.status_code == 201
        disc_id = created.json()["discussion"]["id"]
        app = getattr(author_client, "_shipmap_app")

        voter_clients: list[httpx.AsyncClient] = []
        for i in range(6):
            vc = httpx.AsyncClient(
                transport=httpx.ASGITransport(app=app),
                base_url="http://testserver",
            )
            await _register_and_login(vc, f"conc_voter_{i}")
            voter_clients.append(vc)

        try:
            resps = await asyncio.gather(
                *[vc.post(f"/api/v1/discussions/{disc_id}/upvote") for vc in voter_clients]
            )
            assert all(r.status_code == 200 for r in resps), [r.status_code for r in resps]

            listing = await author_client.get(f"/api/v1/exercises/{SAMPLE_EXERCISE_ID}/discussions")
            assert listing.status_code == 200
            target = next(d for d in listing.json()["discussions"] if d["id"] == disc_id)
            assert target["upvote_count"] == 6
        finally:
            for vc in voter_clients:
                await vc.aclose()


@pytest.mark.asyncio
async def test_concurrent_unique_writes_no_internal_errors(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    migrated_template_db: Path,
) -> None:
    import asyncio

    db_path = tmp_path / "concurrent_uniques.db"
    async with _open_api_client(db_path, monkeypatch, template_db=migrated_template_db) as base_client:
        app = getattr(base_client, "_shipmap_app")

        # 1. Concurrent duplicate register -> one 201, one 409 (never 500)
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app, raise_app_exceptions=False),
            base_url="http://testserver",
        ) as c1, httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app, raise_app_exceptions=False),
            base_url="http://testserver",
        ) as c2:
            r1, r2 = await asyncio.gather(
                c1.post(
                    "/api/v1/auth/register",
                    json={"username": "race_reg_user", "password": "correct-horse-battery-staple"},
                ),
                c2.post(
                    "/api/v1/auth/register",
                    json={"username": "race_reg_user", "password": "correct-horse-battery-staple"},
                ),
            )
            assert sorted([r1.status_code, r2.status_code]) == [201, 409]

        # 2. Concurrent initial workspace PUT, CLI receipt verify, and FSRS rating -> never 500
        async with httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app, raise_app_exceptions=False),
            base_url="http://testserver",
        ) as user_client:
            await _register_and_login(user_client, "race_ops_user")

            ws1, ws2 = await asyncio.gather(
                user_client.put(
                    f"/api/v1/me/workspaces/{SAMPLE_EXERCISE_ID}",
                    json={
                        "files": {"task_store.py": "# a\n"},
                        "active_file_path": "task_store.py",
                        "updated_at": "2026-06-01T10:00:00Z",
                    },
                ),
                user_client.put(
                    f"/api/v1/me/workspaces/{SAMPLE_EXERCISE_ID}",
                    json={
                        "files": {"task_store.py": "# b\n"},
                        "active_file_path": "task_store.py",
                        "updated_at": "2026-06-01T10:00:01Z",
                    },
                ),
            )
            assert [ws1.status_code, ws2.status_code] == [200, 200]

            now = datetime(2026, 6, 1, 10, 0, 0, tzinfo=timezone.utc)
            sha = hashlib.sha256(b"race").hexdigest()
            sig = _sign_cli_receipt(
                receipt_id="rcpt-conc-1",
                exercise_id=SAMPLE_EXERCISE_ID,
                passed=True,
                exit_code=0,
                stdout_sha256=sha,
                verified_at=now,
            )
            cli_body = {
                "receipt_id": "rcpt-conc-1",
                "exercise_id": SAMPLE_EXERCISE_ID,
                "passed": True,
                "exit_code": 0,
                "stdout_sha256": sha,
                "verified_at": now.isoformat(),
                "signature": sig,
            }
            cr1, cr2 = await asyncio.gather(
                user_client.post("/api/v1/cli/verify", json=cli_body),
                user_client.post("/api/v1/cli/verify", json=cli_body),
            )
            assert sorted([cr1.status_code, cr2.status_code]) == [201, 409]

            fr1, fr2 = await asyncio.gather(
                user_client.post("/api/v1/me/review/atomic-same-directory-temp", json={"rating": 3}),
                user_client.post("/api/v1/me/review/atomic-same-directory-temp", json={"rating": 4}),
            )
            assert [fr1.status_code, fr2.status_code] == [200, 200]


@pytest.mark.asyncio
async def test_lww_timezone_offset_and_edge_inputs(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    migrated_template_db: Path,
) -> None:
    db_path = tmp_path / "edge_inputs.db"
    async with _open_api_client(db_path, monkeypatch, template_db=migrated_template_db) as client:
        await _register_and_login(client, "edge_probe_user")

        # +05:30 vs Z millisecond-accurate LWW comparison
        r_init = await client.put(
            f"/api/v1/me/workspaces/{SAMPLE_EXERCISE_ID}",
            json={
                "files": {"task_store.py": "# 500ms +05:30"},
                "active_file_path": "task_store.py",
                "updated_at": "2026-06-01T15:30:00.500000+05:30",
            },
        )
        assert r_init.status_code == 200
        assert r_init.json()["applied"] is True

        r_older = await client.put(
            f"/api/v1/me/workspaces/{SAMPLE_EXERCISE_ID}",
            json={
                "files": {"task_store.py": "# 499ms Z"},
                "active_file_path": "task_store.py",
                "updated_at": "2026-06-01T10:00:00.499000Z",
            },
        )
        assert r_older.status_code == 200
        assert r_older.json()["applied"] is False
        assert r_older.json()["conflict_reason"] == "server_newer"

        r_newer = await client.put(
            f"/api/v1/me/workspaces/{SAMPLE_EXERCISE_ID}",
            json={
                "files": {"task_store.py": "# 501ms +05:30"},
                "active_file_path": "task_store.py",
                "updated_at": "2026-06-01T15:30:00.501000+05:30",
            },
        )
        assert r_newer.status_code == 200
        assert r_newer.json()["applied"] is True

        # Edge [[...]] wikilinks: nested brackets, whitespace, CRLF, non-existent slugs
        note_resp = await client.put(
            f"/api/v1/me/notes/{SAMPLE_EXERCISE_ID}",
            json={
                "project_id": SAMPLE_PROJECT_ID,
                "markdown": (
                    "Nested [[foo [[cli-http-task-runner]]]]\r\n"
                    "Spaces [[  sql-expense-ledger  ]]\r\n"
                    "CRLF [[cli-http-task-runner\r\n]]\r\n"
                    "Missing [[does-not-exist]] [[   ]] [[]]\r\n"
                ),
            },
        )
        assert note_resp.status_code == 200
        assert note_resp.json()["note"]["linked_projects_array"] == [
            "cli-http-task-runner",
            "sql-expense-ledger",
        ]

        # Path traversal & invalid slug rejection
        for bad_slug in (
            "../../etc/passwd",
            "cli-http-task-runner/../../etc/passwd",
            "%2e%2e/%2e%2e/etc/passwd",
        ):
            assert (await client.get(f"/api/v1/exercises/{bad_slug}")).status_code == 404
            assert (await client.get(f"/api/v1/me/workspaces/{bad_slug}")).status_code == 404
            assert (await client.get(f"/api/v1/me/progress/{bad_slug}")).status_code == 404


@pytest.mark.asyncio
async def test_fsrs_fresh_device_empty_sync_pulls_non_due_cards(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    migrated_template_db: Path,
) -> None:
    db_path = tmp_path / "fsrs_empty_pull.db"
    async with _open_api_client(db_path, monkeypatch, template_db=migrated_template_db) as client:
        await _register_and_login(client, "fresh_device_user")

        # Rate a card Easy (4) -> moves to state="review" with due_at > now
        r_rate = await client.post(
            "/api/v1/me/review/atomic-file-writes:atomic-same-directory-temp",
            json={"rating": 4},
        )
        assert r_rate.status_code == 200
        rated_card = r_rate.json()["card"]
        assert rated_card["state"] == "review"
        assert rated_card["scheduled_days"] >= 1

        # Queue omits future-due cards, leaving (total_cards - 1) new cards
        from app.services.curriculum import get_curriculum_store

        total_cards = len(get_curriculum_store().quiz_cards)
        queue = await client.get("/api/v1/me/review/queue?limit=200")
        assert queue.status_code == 200
        assert queue.json()["due_count"] == 0
        assert queue.json()["new_count"] == total_cards - 1

        # Fresh device calls POST /api/v1/me/review/sync with {"cards": []}
        # Must return all persisted user cards including non-due future cards
        sync_resp = await client.post("/api/v1/me/review/sync", json={"cards": []})
        assert sync_resp.status_code == 200, sync_resp.text
        sdata = sync_resp.json()
        assert sdata["applied_count"] == 0
        assert sdata["conflict_count"] == 0
        assert len(sdata["cards"]) == 1
        assert sdata["cards"][0]["quiz_item_id"] == "atomic-file-writes:atomic-same-directory-temp"
        assert sdata["cards"][0]["state"] == "review"
        assert sdata["cards"][0]["scheduled_days"] == rated_card["scheduled_days"]
