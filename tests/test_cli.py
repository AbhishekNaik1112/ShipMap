"""Unit and end-to-end integration tests for Tier 3 shipmap-cli."""

from __future__ import annotations

import hashlib
import hmac
import importlib
import json
import os
import subprocess
import sys
from pathlib import Path
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient

REPO_ROOT = Path(__file__).resolve().parent.parent
CONTENT_DIR = REPO_ROOT / "dist" / "shipmap_local.db"
APPS_API_DIR = REPO_ROOT / "apps" / "api"

if str(APPS_API_DIR) not in sys.path:
    sys.path.insert(0, str(APPS_API_DIR))

from shipmap_cli.cli import main  # noqa: E402
from shipmap_cli.config import normalize_session_cookie, scrub_secrets  # noqa: E402
from shipmap_cli.manifest import (  # noqa: E402
    MANIFEST_FILENAME,
    RECEIPT_FILENAME,
    PathTraversalError,
    compute_test_suite_hash,
    safe_resolve_relative,
)
from shipmap_cli.runners import (  # noqa: E402
    DockerAdapter,
    K6Adapter,
    LlmEvalAdapter,
    NodeTestAdapter,
    PlaywrightAdapter,
    PytestAdapter,
    select_adapter,
)
from shipmap_cli.signing import build_canonical_string, sign_receipt  # noqa: E402


def _run_alembic_upgrade(db_path: Path, secret_env: dict[str, str]) -> None:
    env = os.environ.copy()
    env["DATABASE_URL"] = f"sqlite+aiosqlite:///{db_path.as_posix()}"
    env["SECRET_KEY"] = "shipmap-cli-test-secret-key-32bytes"
    env["SHIPMAP_SQLITE_PATH"] = str(CONTENT_DIR)
    env.pop("REDIS_URL", None)
    env.pop("CLI_RECEIPT_SECRET", None)
    env.pop("CLI_SIGNING_SECRET", None)
    env.update(secret_env)
    res = subprocess.run(
        [sys.executable, "-m", "alembic", "upgrade", "head"],
        cwd=APPS_API_DIR,
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )
    assert res.returncode == 0, f"Alembic failed:\n{res.stdout}\n{res.stderr}"


def _write_passing_task_store(workspace: Path) -> None:
    (workspace / "starter" / "task_store.py").write_text(
        '''from __future__ import annotations

import argparse
import json
import os
import sys
import tempfile
from pathlib import Path
from typing import Any

VALID_TRANSITIONS = {
    "pending": {"in_progress"},
    "in_progress": {"done", "failed"},
    "failed": {"pending"},
    "done": set(),
}


def load_store(path: Path) -> dict[str, Any]:
    if not path.exists():
        return {"schema_version": 1, "tasks": []}
    return json.loads(path.read_text(encoding="utf-8"))


def save_store(path: Path, store: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(prefix=".tmp_task_store_", dir=str(path.parent))
    tmp_path = Path(tmp_name)
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            json.dump(store, fh, indent=2)
            fh.flush()
            os.fsync(fh.fileno())
        os.replace(tmp_path, path)
    except Exception:
        if tmp_path.exists():
            tmp_path.unlink(missing_ok=True)
        raise


def add_task(store: dict[str, Any], task_id: str, title: str) -> dict[str, Any]:
    for task in store["tasks"]:
        if task["id"] == task_id:
            raise ValueError(f"Duplicate task id: {task_id}")
    record = {"id": task_id, "title": title, "status": "pending", "attempts": 0}
    store["tasks"].append(record)
    return record


def transition_task(store: dict[str, Any], task_id: str, new_status: str) -> dict[str, Any]:
    for task in store["tasks"]:
        if task["id"] == task_id:
            current = task["status"]
            if new_status not in VALID_TRANSITIONS.get(current, set()):
                raise ValueError(f"Invalid transition {current} -> {new_status}")
            task["status"] = new_status
            if new_status == "in_progress":
                task["attempts"] = int(task.get("attempts", 0)) + 1
            return task
    raise ValueError(f"Unknown task id: {task_id}")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--store", required=True)
    sub = parser.add_subparsers(dest="cmd", required=True)
    p_add = sub.add_parser("add")
    p_add.add_argument("--id", required=True)
    p_add.add_argument("--title", required=True)
    p_tr = sub.add_parser("transition")
    p_tr.add_argument("--id", required=True)
    p_tr.add_argument("--status", required=True)
    sub.add_parser("list")
    args = parser.parse_args(argv)

    store_path = Path(args.store)
    store = load_store(store_path)
    try:
        if args.cmd == "add":
            task = add_task(store, args.id, args.title)
            save_store(store_path, store)
            print(json.dumps(task))
        elif args.cmd == "transition":
            task = transition_task(store, args.id, args.status)
            save_store(store_path, store)
            print(json.dumps(task))
        elif args.cmd == "list":
            print(json.dumps(store["tasks"]))
        return 0
    except ValueError as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 1
''',
        encoding="utf-8",
    )


def _write_passing_mcp_server(workspace: Path) -> None:
    (workspace / "starter" / "mcp_server.ts").write_text(
        '''import * as fs from "node:fs";
import * as path from "node:path";

export interface JsonRpcRequest {
  jsonrpc: "2.0";
  id: string | number;
  method: string;
  params?: Record<string, unknown>;
}

export interface JsonRpcResponse {
  jsonrpc: "2.0";
  id: string | number;
  result?: unknown;
  error?: { code: number; message: string };
}

export function resolveInsideWorkspace(workspaceRoot: string, relPath: string): string {
  const root = path.resolve(workspaceRoot);
  const resolved = path.resolve(root, relPath);
  const rel = path.relative(root, resolved);
  if (rel.startsWith("..") || path.isAbsolute(rel)) {
    throw new Error(`Path escapes workspace root: ${relPath}`);
  }
  return resolved;
}

export async function handleJsonRpc(
  req: JsonRpcRequest,
  workspaceRoot: string,
): Promise<JsonRpcResponse> {
  if (req.method === "initialize") {
    return {
      jsonrpc: "2.0",
      id: req.id,
      result: { protocolVersion: "2024-11-05", capabilities: { tools: {} } },
    };
  }
  if (req.method === "tools/list") {
    return {
      jsonrpc: "2.0",
      id: req.id,
      result: {
        tools: [
          {
            name: "read_spec",
            inputSchema: { type: "object", properties: { path: { type: "string" } }, required: ["path"] },
          },
          {
            name: "search_symbol",
            inputSchema: { type: "object", properties: { symbol: { type: "string" } }, required: ["symbol"] },
          },
        ],
      },
    };
  }
  if (req.method === "tools/call") {
    const params = req.params ?? {};
    const name = String(params.name ?? "");
    const args = (params.arguments ?? {}) as Record<string, unknown>;
    if (name === "read_spec") {
      try {
        const target = resolveInsideWorkspace(workspaceRoot, String(args.path ?? ""));
        const text = fs.readFileSync(target, "utf8");
        return {
          jsonrpc: "2.0",
          id: req.id,
          result: { isError: false, content: [{ type: "text", text }] },
        };
      } catch (err) {
        return {
          jsonrpc: "2.0",
          id: req.id,
          result: { isError: true, content: [{ type: "text", text: String(err) }] },
        };
      }
    }
    return {
      jsonrpc: "2.0",
      id: req.id,
      result: { isError: true, content: [{ type: "text", text: `Unknown tool: ${name}` }] },
    };
  }
  return {
    jsonrpc: "2.0",
    id: req.id,
    error: { code: -32601, message: `Method not found: ${req.method}` },
  };
}
''',
        encoding="utf-8",
    )


# ---------------------------------------------------------------------------
# 1. `shipmap list`
# ---------------------------------------------------------------------------


def test_cli_list_filters_and_json(capsys: pytest.CaptureFixture[str], tmp_path: Path) -> None:
    rc = main(["list", "--content-dir", str(CONTENT_DIR), "--json"])
    assert rc == 0
    data = json.loads(capsys.readouterr().out)
    assert len(data["tracks"]) >= 4
    track_ids = {t["id"] for t in data["tracks"]}
    assert "00-foundation" in track_ids
    assert "05-genai-engineering" in track_ids

    # --track number and --tier filter
    rc_filtered = main(
        ["list", "--content-dir", str(CONTENT_DIR), "--track", "00", "--tier", "wasm", "--json"]
    )
    assert rc_filtered == 0
    filtered = json.loads(capsys.readouterr().out)
    assert len(filtered["tracks"]) == 1
    assert filtered["tracks"][0]["id"] == "00-foundation"
    for proj in filtered["tracks"][0]["projects"]:
        for ex in proj["exercises"]:
            assert ex["runtime_tier"] == "wasm"

    # Human text mode
    rc_text = main(["list", "--content-dir", str(CONTENT_DIR), "--track", "05-genai-engineering"])
    assert rc_text == 0
    out_text = capsys.readouterr().out
    assert "05-genai-engineering" in out_text
    assert "grounded-hybrid-rag" in out_text

    # Unknown track -> exit 1
    assert main(["list", "--content-dir", str(CONTENT_DIR), "--track", "99-missing"]) == 1
    capsys.readouterr()

    # Invalid content dir -> exit 1
    assert main(["list", "--content-dir", str(tmp_path / "missing_content")]) == 1
    capsys.readouterr()


# ---------------------------------------------------------------------------
# 2. `shipmap init`, Path Traversal Guard, and Deterministic test_suite_hash
# ---------------------------------------------------------------------------


def test_cli_init_two_arg_and_slash_syntax(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    ws_two_arg = tmp_path / "ws_two_arg"
    rc1 = main(
        [
            "init",
            "cli-http-task-runner",
            "01-atomic-task-store",
            "--dir",
            str(ws_two_arg),
            "--content-dir",
            str(CONTENT_DIR),
        ]
    )
    assert rc1 == 0
    capsys.readouterr()
    assert (ws_two_arg / "starter" / "task_store.py").is_file()
    assert (ws_two_arg / "tests" / "test_task_store.py").is_file()
    manifest1 = json.loads((ws_two_arg / MANIFEST_FILENAME).read_text(encoding="utf-8"))
    assert manifest1["exercise_id"] == "cli-http-task-runner/01-atomic-task-store"
    assert len(manifest1["test_suite_hash"]) == 64

    # Slash syntax with default cwd workspace location
    monkeypatch.chdir(tmp_path)
    rc2 = main(
        [
            "init",
            "cli-http-task-runner/01-atomic-task-store",
            "--content-dir",
            str(CONTENT_DIR),
        ]
    )
    assert rc2 == 0
    capsys.readouterr()
    ws_slash = tmp_path / ".shipmap-workspaces" / "cli-http-task-runner" / "01-atomic-task-store"
    assert (ws_slash / MANIFEST_FILENAME).is_file()
    manifest2 = json.loads((ws_slash / MANIFEST_FILENAME).read_text(encoding="utf-8"))
    assert manifest2["test_suite_hash"] == manifest1["test_suite_hash"]

    # Non-empty dir refused without --force, allowed with --force (and clears stale receipt)
    stale_receipt = ws_two_arg / RECEIPT_FILENAME
    stale_receipt.write_text('{"receipt_id": "stale"}\n', encoding="utf-8")
    assert (
        main(
            [
                "init",
                "cli-http-task-runner",
                "--dir",
                str(ws_two_arg),
                "--content-dir",
                str(CONTENT_DIR),
            ]
        )
        == 1
    )
    capsys.readouterr()
    assert stale_receipt.is_file()
    assert (
        main(
            [
                "init",
                "cli-http-task-runner",
                "--dir",
                str(ws_two_arg),
                "--force",
                "--content-dir",
                str(CONTENT_DIR),
            ]
        )
        == 0
    )
    capsys.readouterr()
    assert not stale_receipt.exists()


def test_path_traversal_guard_and_crlf_hash_determinism(tmp_path: Path) -> None:
    root = tmp_path / "root"
    root.mkdir()
    for bad in ("../escape.py", "../../etc/passwd", "/abs/path.py", "C:\\Windows\\win.ini", ""):
        with pytest.raises(PathTraversalError):
            safe_resolve_relative(root, bad)

    ok = safe_resolve_relative(root, "sub/test_file.py")
    assert ok == (root / "sub" / "test_file.py").resolve()

    # Deterministic test_suite_hash across CRLF vs LF and ignored __pycache__
    ws_lf = tmp_path / "ws_lf"
    ws_crlf = tmp_path / "ws_crlf"
    (ws_lf / "tests").mkdir(parents=True)
    (ws_crlf / "tests").mkdir(parents=True)
    (ws_lf / "tests" / "test_a.py").write_bytes(b"def test_ok():\n    assert 1 == 1\n")
    (ws_crlf / "tests" / "test_a.py").write_bytes(b"def test_ok():\r\n    assert 1 == 1\r\n")
    (ws_lf / "tests" / "__pycache__").mkdir()
    (ws_lf / "tests" / "__pycache__" / "test_a.cpython-311.pyc").write_bytes(b"\x00\x01\x02")

    h_lf = compute_test_suite_hash(ws_lf)
    h_crlf = compute_test_suite_hash(ws_crlf)
    assert h_lf == h_crlf
    assert len(h_lf) == 64


# ---------------------------------------------------------------------------
# 3. `shipmap test` / `verify` & Tamper Detection
# ---------------------------------------------------------------------------


def test_verify_pytest_starter_pass_and_tamper_guard(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    ws = tmp_path / "ws_py"
    assert (
        main(
            [
                "init",
                "cli-http-task-runner/01-atomic-task-store",
                "--dir",
                str(ws),
                "--content-dir",
                str(CONTENT_DIR),
            ]
        )
        == 0
    )
    capsys.readouterr()

    # Starter fails with structured JSON output by default (exit 1)
    rc_fail = main(["test", str(ws)])
    assert rc_fail == 1
    fail_report = json.loads(capsys.readouterr().out)
    assert fail_report["runner"] == "pytest"
    assert fail_report["tamper_detected"] is False
    assert fail_report["passed"] is False
    assert fail_report["failed_count"] >= 1
    assert (ws / RECEIPT_FILENAME).is_file()

    # Passing solution succeeds (exit 0)
    _write_passing_task_store(ws)
    rc_pass = main(["verify", str(ws), "--json"])
    assert rc_pass == 0
    pass_report = json.loads(capsys.readouterr().out)
    assert pass_report["passed"] is True
    assert pass_report["passed_count"] == 4
    assert pass_report["failed_count"] == 0
    assert pass_report["total_count"] == 4
    assert pass_report["tamper_detected"] is False

    # Text format works when explicitly requested
    assert main(["verify", str(ws), "--format", "text"]) == 0
    text_out = capsys.readouterr().out
    assert "[PASSED]" in text_out

    # Tamper detection: modifying a test file exits 2 with tamper_detected: true
    test_file = ws / "tests" / "test_task_store.py"
    original_content = test_file.read_text(encoding="utf-8")
    test_file.write_text("def test_cheat():\n    assert True\n", encoding="utf-8")
    rc_tamper = main(["verify", str(ws)])
    assert rc_tamper == 2
    tamper_report = json.loads(capsys.readouterr().out)
    assert tamper_report["tamper_detected"] is True
    assert tamper_report["passed"] is False

    # Restore and inject an extra file -> also exits 2
    test_file.write_text(original_content, encoding="utf-8")
    injected = ws / "tests" / "test_injected.py"
    injected.write_text("def test_extra():\n    assert True\n", encoding="utf-8")
    assert main(["test", str(ws)]) == 2
    assert json.loads(capsys.readouterr().out)["tamper_detected"] is True

    # Delete test file -> also exits 2
    injected.unlink()
    test_file.unlink()
    assert main(["verify", str(ws)]) == 2
    assert json.loads(capsys.readouterr().out)["tamper_detected"] is True


def test_node_test_adapter_no_workspace_mutation(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    ws = tmp_path / "ws_ts"
    assert (
        main(
            [
                "init",
                "mcp-spec-to-pr-pipeline/01-mcp-repo-server",
                "--dir",
                str(ws),
                "--content-dir",
                str(CONTENT_DIR),
            ]
        )
        == 0
    )
    capsys.readouterr()

    before_tests = sorted(p.relative_to(ws / "tests").as_posix() for p in (ws / "tests").rglob("*") if p.is_file())
    assert before_tests == ["mcp_server.test.ts"]

    # Starter fails cleanly
    rc_fail = main(["verify", str(ws)])
    assert rc_fail == 1
    fail_report = json.loads(capsys.readouterr().out)
    assert fail_report["runner"] == "node_test"
    assert fail_report["passed"] is False
    assert fail_report["failed_count"] == 3

    # Write passing TS solution and verify multiple times
    _write_passing_mcp_server(ws)
    rc_pass = main(["verify", str(ws)])
    assert rc_pass == 0
    pass_report = json.loads(capsys.readouterr().out)
    assert pass_report["runner"] == "node_test"
    assert pass_report["passed"] is True
    assert pass_report["passed_count"] == 3
    assert pass_report["failed_count"] == 0

    after_tests = sorted(p.relative_to(ws / "tests").as_posix() for p in (ws / "tests").rglob("*") if p.is_file())
    assert after_tests == ["mcp_server.test.ts"]

    # Consecutive submit --dry-run must NOT detect tamper (no .mjs files written into tests/)
    rc_dry = main(["submit", str(ws), "--api-url", "http://localhost:8000", "--dry-run"])
    assert rc_dry == 0
    capsys.readouterr()


def test_node_test_adapter_ephemeral_temp_fallback(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    ws = tmp_path / "ws_node_fallback"
    (ws / "starter").mkdir(parents=True)
    (ws / "tests").mkdir(parents=True)
    (ws / "starter" / "mod.ts").write_text("export const x = 1;\n", encoding="utf-8")
    (ws / "tests" / "mod.test.ts").write_text(
        'import { x } from "../starter/mod.ts";\n', encoding="utf-8"
    )

    calls: list[Path] = []

    def fake_exec(cmd: list[str], cwd: Path, env: dict[str, str], timeout_s: int):
        calls.append(cwd)
        if len(calls) == 1:
            return 1, "", "ERR_UNKNOWN_FILE_EXTENSION: Unknown file extension .ts", 5
        assert cwd != ws
        assert (cwd / "package.json").is_file()
        assert (cwd / "tests" / "mod.test.mjs").is_file()
        assert (cwd / "starter" / "mod.mjs").is_file()
        return 0, "ℹ tests 1\nℹ pass 1\nℹ fail 0\n", "", 15

    monkeypatch.setattr("shipmap_cli.runners._exec_subprocess", fake_exec)
    res = NodeTestAdapter().run(ws, "node --test tests/mod.test.ts", 30)
    assert res.passed is True
    assert res.passed_count == 1
    assert len(calls) == 2
    assert sorted(p.name for p in (ws / "tests").iterdir()) == ["mod.test.ts"]


# ---------------------------------------------------------------------------
# 4. Runner Adapters & LLM API Key Scrubbing
# ---------------------------------------------------------------------------


def test_runner_adapters_and_llm_key_scrubbing(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    assert isinstance(select_adapter("pytest tests/test_a.py -v"), PytestAdapter)
    assert isinstance(select_adapter("node --test tests/a.test.ts"), NodeTestAdapter)
    assert isinstance(select_adapter("docker compose up --exit-code-from app"), DockerAdapter)
    assert isinstance(select_adapter("npx playwright test"), PlaywrightAdapter)
    assert isinstance(select_adapter("k6 run load.js"), K6Adapter)
    assert isinstance(select_adapter("pytest tests/eval.py", mode="eval_harness"), LlmEvalAdapter)

    # DockerAdapter
    monkeypatch.setattr(
        "shipmap_cli.runners._exec_subprocess",
        lambda cmd, cwd, env, timeout_s: (0, "Container ok\n", "", 42),
    )
    docker_res = DockerAdapter().run(tmp_path, "docker compose run --rm tests", 30)
    assert docker_res.passed is True
    assert docker_res.metrics["docker_exit_code"] == 0

    # PlaywrightAdapter JSON parsing
    pw_json = json.dumps({"stats": {"expected": 5, "unexpected": 0, "flaky": 1, "skipped": 0, "duration": 912}})
    monkeypatch.setattr(
        "shipmap_cli.runners._exec_subprocess",
        lambda cmd, cwd, env, timeout_s: (0, pw_json, "", 912),
    )
    pw_res = PlaywrightAdapter().run(tmp_path, "npx playwright test", 30)
    assert pw_res.passed is True
    assert pw_res.passed_count == 6
    assert pw_res.total_count == 6
    assert pw_res.metrics["playwright_duration_ms"] == 912

    # K6Adapter --summary-export parsing
    def fake_k6_exec(cmd: list[str], cwd: Path, env: dict[str, str], timeout_s: int):
        idx = cmd.index("--summary-export")
        Path(cmd[idx + 1]).write_text(
            json.dumps(
                {
                    "metrics": {
                        "http_req_duration": {"values": {"p(95)": 48.2, "avg": 21.5}},
                        "http_req_failed": {"values": {"rate": 0.0}},
                        "checks": {"values": {"passes": 100, "fails": 0}},
                    }
                }
            ),
            encoding="utf-8",
        )
        return 0, "k6 done", "", 250

    monkeypatch.setattr("shipmap_cli.runners._exec_subprocess", fake_k6_exec)
    k6_res = K6Adapter().run(tmp_path, "k6 run script.js", 30)
    assert k6_res.passed is True
    assert k6_res.passed_count == 100
    assert k6_res.metrics["http_req_duration_p95_ms"] == 48.2

    # LlmEvalAdapter scrubs all 5 LLM API keys from stdout, stderr, and metrics while passing env to child
    monkeypatch.setenv("OPENAI_API_KEY", "sk-proj-secret-openai-999999")
    monkeypatch.setenv("ANTHROPIC_API_KEY", "sk-ant-secret-anthropic-888888")
    monkeypatch.setenv("GEMINI_API_KEY", "AIzaSySecretGeminiKeyValue1234567")
    monkeypatch.setenv("OPENROUTER_API_KEY", "sk-or-v1-secret-openrouter-77777")
    monkeypatch.setenv("GROQ_API_KEY", "gsk_secretgroqkeyvalue666666")

    seen_child_env: dict[str, str] = {}

    def fake_eval_exec(cmd: list[str], cwd: Path, env: dict[str, str], timeout_s: int):
        seen_child_env.update(env)
        out = (
            "OPENAI_API_KEY=sk-proj-secret-openai-999999\n"
            "Token: sk-ant-secret-anthropic-888888 and AIzaSySecretGeminiKeyValue1234567\n"
            + json.dumps(
                {
                    "passed_count": 3,
                    "failed_count": 0,
                    "total_count": 3,
                    "metrics": {
                        "OPENAI_API_KEY": "sk-proj-secret-openai-999999",
                        "openrouter_note": "sk-or-v1-secret-openrouter-77777",
                        "pass_at_1": 1.0,
                    },
                }
            )
        )
        err = "debug gsk_secretgroqkeyvalue666666"
        return 0, out, err, 150

    monkeypatch.setattr("shipmap_cli.runners._exec_subprocess", fake_eval_exec)
    eval_res = LlmEvalAdapter().run(tmp_path, "shipmap-eval run suite.yaml", 30)
    assert seen_child_env["OPENAI_API_KEY"] == "sk-proj-secret-openai-999999"
    for leaked in (
        "sk-proj-secret-openai-999999",
        "sk-ant-secret-anthropic-888888",
        "AIzaSySecretGeminiKeyValue1234567",
        "sk-or-v1-secret-openrouter-77777",
        "gsk_secretgroqkeyvalue666666",
    ):
        assert leaked not in eval_res.stdout
        assert leaked not in eval_res.stderr
        assert leaked not in json.dumps(eval_res.metrics)
    assert eval_res.metrics["OPENAI_API_KEY"] == "[REDACTED]"
    assert eval_res.metrics["pass_at_1"] == 1.0
    assert "[REDACTED]" in scrub_secrets("GEMINI_API_KEY=AIzaSySecretGeminiKeyValue1234567")


# ---------------------------------------------------------------------------
# 5. `shipmap submit` (--dry-run, Post-Verify Tamper, Fail-Fast Auth, E2E API)
# ---------------------------------------------------------------------------


def test_submit_dry_run_post_verify_tamper_and_fail_fast_auth(
    tmp_path: Path, capsys: pytest.CaptureFixture[str], monkeypatch: pytest.MonkeyPatch
) -> None:
    ws = tmp_path / "ws_sub"
    assert (
        main(
            [
                "init",
                "cli-http-task-runner/01-atomic-task-store",
                "--dir",
                str(ws),
                "--content-dir",
                str(CONTENT_DIR),
            ]
        )
        == 0
    )
    capsys.readouterr()

    # Missing receipt without --run -> exit 1
    assert main(["submit", str(ws), "--api-url", "http://testserver", "--dry-run"]) == 1
    capsys.readouterr()

    # Passing solution + verify
    _write_passing_task_store(ws)
    assert main(["verify", str(ws)]) == 0
    capsys.readouterr()

    # Fail-fast without auth when --dry-run is not set (must NOT call httpx)
    called = False

    def fail_if_called(*args: Any, **kwargs: Any) -> Any:
        nonlocal called
        called = True
        raise AssertionError("Network should not be called when auth is missing")

    monkeypatch.setattr(httpx.Client, "post", fail_if_called)
    monkeypatch.delenv("SHIPMAP_SESSION_COOKIE", raising=False)
    monkeypatch.delenv("SHIPMAP_USERNAME", raising=False)
    monkeypatch.delenv("SHIPMAP_PASSWORD", raising=False)
    assert main(["submit", str(ws), "--api-url", "http://testserver"]) == 1
    capsys.readouterr()
    assert called is False

    # --dry-run inspects exact signed payload without network call
    assert main(["submit", str(ws), "--api-url", "http://testserver", "--dry-run"]) == 0
    dry = json.loads(capsys.readouterr().out)
    assert dry["endpoint"] == "http://testserver/api/v1/cli/verify"
    assert dry["payload"]["exercise_id"] == "cli-http-task-runner/01-atomic-task-store"
    assert dry["payload"]["passed"] is True
    assert len(dry["payload"]["signature"]) == 64
    assert dry["canonical_string"] == build_canonical_string(
        receipt_id=dry["payload"]["receipt_id"],
        exercise_id=dry["payload"]["exercise_id"],
        passed=dry["payload"]["passed"],
        exit_code=dry["payload"]["exit_code"],
        stdout_sha256=dry["payload"]["stdout_sha256"],
        verified_at=dry["payload"]["verified_at"],
    )

    # Post-verify tamper guard: modifying tests/ AFTER verify must fail submit with exit 2 and zero network calls
    (ws / "tests" / "test_task_store.py").write_text("def test_hack():\n    assert True\n", encoding="utf-8")
    assert main(["submit", str(ws), "--api-url", "http://testserver", "--dry-run"]) == 2
    tamper_dry = json.loads(capsys.readouterr().out)
    assert tamper_dry["tamper_detected"] is True
    assert main(["submit", str(ws), "--api-url", "http://testserver", "--cookie", "tok123"]) == 2
    tamper_live = json.loads(capsys.readouterr().out)
    assert tamper_live["tamper_detected"] is True
    assert called is False


@pytest.mark.parametrize("secret_env_var", ["CLI_RECEIPT_SECRET", "CLI_SIGNING_SECRET"])
def test_submit_end_to_end_hmac_parity_with_fastapi_cli_verify(
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
    secret_env_var: str,
) -> None:
    secret_val = f"shared-e2e-secret-{secret_env_var.lower()}"
    db_path = tmp_path / f"e2e_{secret_env_var}.db"
    _run_alembic_upgrade(db_path, {secret_env_var: secret_val})

    monkeypatch.setenv("DATABASE_URL", f"sqlite+aiosqlite:///{db_path.as_posix()}")
    monkeypatch.setenv("SECRET_KEY", "shipmap-cli-test-secret-key-32bytes")
    monkeypatch.setenv("CONTENT_DIR", str(CONTENT_DIR))
    monkeypatch.setenv("COOKIE_SECURE", "false")
    monkeypatch.delenv("CLI_RECEIPT_SECRET", raising=False)
    monkeypatch.delenv("CLI_SIGNING_SECRET", raising=False)
    monkeypatch.delenv("SHIPMAP_CLI_SECRET", raising=False)
    monkeypatch.setenv(secret_env_var, secret_val)

    # Verify HMAC helper parity directly
    sig, _ = sign_receipt(
        receipt_id="r-1",
        exercise_id="cli-http-task-runner/01-atomic-task-store",
        passed=True,
        exit_code=0,
        stdout_sha256="a" * 64,
        verified_at="2026-12-26T12:00:00Z",
        secret=secret_val,
    )
    expected_api_sig = hmac.new(
        secret_val.encode("utf-8"),
        b"r-1|cli-http-task-runner/01-atomic-task-store|1|0|" + b"a" * 64 + b"|2026-12-26T12:00:00Z",
        hashlib.sha256,
    ).hexdigest()
    assert sig == expected_api_sig

    app_main = importlib.import_module("app.main")
    app = app_main.create_app()

    ws = tmp_path / f"ws_{secret_env_var}"
    assert (
        main(
            [
                "init",
                "cli-http-task-runner/01-atomic-task-store",
                "--dir",
                str(ws),
                "--content-dir",
                str(CONTENT_DIR),
            ]
        )
        == 0
    )
    capsys.readouterr()
    _write_passing_task_store(ws)

    with TestClient(app) as tc:
        reg = tc.post(
            "/api/v1/auth/register",
            json={"username": f"cli_e2e_{secret_env_var.lower()}", "password": "correct-horse-battery-staple"},
        )
        assert reg.status_code == 201, reg.text
        raw_cookie = tc.cookies.get("shipmap_session")
        assert raw_cookie
        assert normalize_session_cookie(f"shipmap_session={raw_cookie}") == raw_cookie
        assert normalize_session_cookie(raw_cookie) == raw_cookie

        real_client_cls = httpx.Client

        def _client_with_test_transport(*args: Any, **kwargs: Any) -> httpx.Client:
            kwargs.setdefault("transport", tc._transport)
            return real_client_cls(*args, **kwargs)

        monkeypatch.setattr("shipmap_cli.signing.httpx.Client", _client_with_test_transport)

        # 1. Submit using --run and --cookie "shipmap_session=<token>"
        rc_sub1 = main(
            [
                "submit",
                str(ws),
                "--run",
                "--api-url",
                "http://testserver",
                "--cookie",
                f"shipmap_session={raw_cookie}",
            ]
        )
        assert rc_sub1 == 0
        resp1 = json.loads(capsys.readouterr().out)
        assert resp1["submission"]["exercise_id"] == "cli-http-task-runner/01-atomic-task-store"
        assert resp1["submission"]["passed"] is True
        assert resp1["progress"]["status"] == "passed"

        # 2. Re-verify (new receipt_id) and submit via --username / --password login flow
        assert main(["verify", str(ws)]) == 0
        capsys.readouterr()
        rc_sub2 = main(
            [
                "submit",
                str(ws),
                "--api-url",
                "http://testserver",
                "--username",
                f"cli_e2e_{secret_env_var.lower()}",
                "--password",
                "correct-horse-battery-staple",
            ]
        )
        assert rc_sub2 == 0
        resp2 = json.loads(capsys.readouterr().out)
        assert resp2["submission"]["receipt_id"] != resp1["submission"]["receipt_id"]
        assert resp2["progress"]["status"] == "passed"
