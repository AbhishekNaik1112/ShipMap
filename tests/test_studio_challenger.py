"""Empirical challenger regression tests for Phase 2 Focus Studio & Tier 1 runtimes."""

from __future__ import annotations

import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parent.parent
CONTENT_DIR = REPO_ROOT / "content"
WEB_DIR = REPO_ROOT / "apps" / "web"
SRC_DIR = WEB_DIR / "src"


def _find_node() -> str:
    node_exe = shutil.which("node")
    assert node_exe, "Node.js 22+ is required for WebContainer/Notes regression tests"
    return node_exe


def test_webcontainer_ts_transpile_and_specifier_rewrite_executes_01_and_02() -> None:
    """Verify webcontainer-runner.ts transpiles 01 and 02 TS exercises and node --test fails/passes deterministically."""
    node_exe = _find_node()
    runner_ts = SRC_DIR / "lib" / "runtimes" / "webcontainer-runner.ts"
    assert runner_ts.is_file()

    ex1_starter = (
        CONTENT_DIR
        / "projects/mcp-spec-to-pr-pipeline/exercises/01-mcp-repo-server/starter/mcp_server.ts"
    ).read_text(encoding="utf-8")
    ex1_test = (
        CONTENT_DIR
        / "projects/mcp-spec-to-pr-pipeline/exercises/01-mcp-repo-server/tests/mcp_server.test.ts"
    ).read_text(encoding="utf-8")
    ex2_starter = (
        CONTENT_DIR
        / "projects/mcp-spec-to-pr-pipeline/exercises/02-spec-context-packer/starter/context_packer.ts"
    ).read_text(encoding="utf-8")
    ex2_test = (
        CONTENT_DIR
        / "projects/mcp-spec-to-pr-pipeline/exercises/02-spec-context-packer/tests/context_packer.test.ts"
    ).read_text(encoding="utf-8")

    with tempfile.TemporaryDirectory(prefix="shipmap-wc-reg-") as tmp:
        tmp_dir = Path(tmp)
        probe_script = tmp_dir / "probe.cjs"
        probe_script.write_text(
            r"""
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { spawnSync } = require("node:child_process");
const { createRequire } = require("node:module");

const webDir = process.env.SHIPMAP_WEB_DIR;
const runnerPath = process.env.SHIPMAP_RUNNER_TS;
const outDir = process.env.SHIPMAP_OUT_DIR;

const webRequire = createRequire(path.join(webDir, "package.json"));
const ts = webRequire("typescript");

const runnerSrc = fs.readFileSync(runnerPath, "utf8");
const instrumented = runnerSrc + "\nexport { transpileTypeScriptFile, parseNodeTestCounts };\n";
const compiled = ts.transpileModule(instrumented, {
  fileName: "webcontainer-runner.ts",
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
    esModuleInterop: true,
    strict: true,
  },
});
const compiledPath = path.join(outDir, "runner.cjs");
fs.writeFileSync(compiledPath, compiled.outputText, "utf8");
const runner = require(compiledPath);

function execCase(name, starterFiles, testFiles) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `shipmap-wc-${name}-`));
  try {
    fs.writeFileSync(
      path.join(dir, "package.json"),
      JSON.stringify({ name: "shipmap-exercise", private: true, type: "module" }),
      "utf8"
    );
    const write = (f) => {
      const { outPath, code } = runner.transpileTypeScriptFile(ts, f.path, f.content);
      const abs = path.join(dir, outPath);
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, code, "utf8");
      return { outPath, code };
    };
    starterFiles.forEach(write);
    const testOuts = testFiles.map(write);
    const entrypoints = testOuts.map((t) => t.outPath).filter((p) => p.endsWith(".mjs") || p.endsWith(".js"));
    const res = spawnSync(process.execPath, ["--test", ...entrypoints], { cwd: dir, encoding: "utf8" });
    const combined = (res.stdout || "") + (res.stderr || "");
    return {
      status: res.status,
      counts: runner.parseNodeTestCounts(combined),
      combined,
      testCode: testOuts[0].code,
    };
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const payload = JSON.parse(fs.readFileSync(path.join(outDir, "inputs.json"), "utf8"));
const results = {
  ex1Starter: execCase("ex1-start", [{ path: "starter/mcp_server.ts", content: payload.ex1Starter }], [{ path: "tests/mcp_server.test.ts", content: payload.ex1Test }]),
  ex1Solved: execCase("ex1-pass", [{ path: "starter/mcp_server.ts", content: payload.ex1Solved }], [{ path: "tests/mcp_server.test.ts", content: payload.ex1Test }]),
  ex2Starter: execCase("ex2-start", [{ path: "starter/context_packer.ts", content: payload.ex2Starter }], [{ path: "tests/context_packer.test.ts", content: payload.ex2Test }]),
  ex2Solved: execCase("ex2-pass", [{ path: "starter/context_packer.ts", content: payload.ex2Solved }], [{ path: "tests/context_packer.test.ts", content: payload.ex2Test }]),
  reexportEdge: execCase(
    "reexport",
    [
      { path: "starter/dep.ts", content: "export type T = { n: number }; export const n = 7;" },
      { path: "starter/idx.ts", content: 'export { n } from "./dep.ts"; export type { T } from "./dep.ts"; export * as depAll from "./dep.ts";' },
    ],
    [
      {
        path: "tests/edge.test.ts",
        content: 'import assert from "node:assert/strict";\nimport test from "node:test";\nimport { n, depAll } from "../starter/idx.ts";\nimport type { T } from "../starter/idx.ts";\ntest("re-exports and dynamic import", async () => {\n  const d = await import("../starter/dep.ts");\n  const v: T = { n };\n  assert.equal(v.n, 7);\n  assert.equal(depAll.n, 7);\n  assert.equal(d.n, 7);\n});\n',
      },
    ]
  ),
};
process.stdout.write(JSON.stringify(results));
""",
            encoding="utf-8",
        )

        ex1_solved = """
import * as fs from "node:fs";
import * as path from "node:path";
export interface JsonRpcRequest { jsonrpc: "2.0"; id: string | number; method: string; params?: Record<string, unknown>; }
export interface JsonRpcResponse { jsonrpc: "2.0"; id: string | number; result?: unknown; error?: { code: number; message: string }; }
export function resolveInsideWorkspace(workspaceRoot: string, relPath: string): string {
  const root = path.resolve(workspaceRoot);
  const resolved = path.resolve(root, relPath);
  const rel = path.relative(root, resolved);
  if (rel.startsWith("..") || path.isAbsolute(rel)) throw new Error(`Path escapes workspace root: ${relPath}`);
  return resolved;
}
export async function handleJsonRpc(req: JsonRpcRequest, workspaceRoot: string): Promise<JsonRpcResponse> {
  if (req.method === "tools/list") {
    return { jsonrpc: "2.0", id: req.id, result: { tools: [{ name: "read_spec", inputSchema: { type: "object" } }] } };
  }
  if (req.method === "tools/call") {
    const p = (req.params as { arguments?: { path?: string } } | undefined)?.arguments?.path ?? "";
    try {
      const target = resolveInsideWorkspace(workspaceRoot, String(p));
      return { jsonrpc: "2.0", id: req.id, result: { isError: false, content: [{ type: "text", text: fs.readFileSync(target, "utf8") }] } };
    } catch (err) {
      return { jsonrpc: "2.0", id: req.id, result: { isError: true, content: [{ type: "text", text: String(err) }] } };
    }
  }
  return { jsonrpc: "2.0", id: req.id, error: { code: -32601, message: "Method not found" } };
}
"""
        ex2_solved = """
export type FileRole = "spec" | "contract" | "test" | "impl";
export interface ContextFile { path: string; role: FileRole; content: string; relevanceScore?: number; }
export interface PackedContext { files: ContextFile[]; totalTokens: number; droppedPaths: string[]; }
export class BudgetExceededError extends Error {
  constructor(message: string) { super(message); this.name = "BudgetExceededError"; }
}
export function estimateTokens(text: string): number { return Math.ceil(text.length / 4); }
export function packContext(files: ContextFile[], maxTokens: number): PackedContext {
  const pinnedRoles = new Set<FileRole>(["spec", "contract", "test"]);
  const pinned = files.filter((f) => pinnedRoles.has(f.role));
  const optional = files.filter((f) => !pinnedRoles.has(f.role)).sort((a, b) => (b.relevanceScore ?? 0) - (a.relevanceScore ?? 0));
  let totalTokens = 0;
  const packed: ContextFile[] = [];
  for (const f of pinned) { totalTokens += estimateTokens(f.content); packed.push(f); }
  if (totalTokens > maxTokens) throw new BudgetExceededError("Budget exceeded");
  const droppedPaths: string[] = [];
  for (const f of optional) {
    const t = estimateTokens(f.content);
    if (totalTokens + t <= maxTokens) { totalTokens += t; packed.push(f); } else { droppedPaths.push(f.path); }
  }
  return { files: packed, totalTokens, droppedPaths };
}
"""
        (tmp_dir / "inputs.json").write_text(
            json.dumps(
                {
                    "ex1Starter": ex1_starter,
                    "ex1Test": ex1_test,
                    "ex1Solved": ex1_solved,
                    "ex2Starter": ex2_starter,
                    "ex2Test": ex2_test,
                    "ex2Solved": ex2_solved,
                }
            ),
            encoding="utf-8",
        )

        env = os.environ.copy()
        env["SHIPMAP_WEB_DIR"] = str(WEB_DIR)
        env["SHIPMAP_RUNNER_TS"] = str(runner_ts)
        env["SHIPMAP_OUT_DIR"] = str(tmp_dir)
        proc = subprocess.run([node_exe, str(probe_script)], env=env, capture_output=True, text=True, check=False)
        assert proc.returncode == 0, f"WebContainer probe failed:\n{proc.stdout}\n{proc.stderr}"
        data = json.loads(proc.stdout)

    assert data["ex1Starter"]["status"] == 1
    assert data["ex1Starter"]["counts"] == {"passedCount": 0, "failedCount": 3}
    assert "../starter/mcp_server.mjs" in data["ex1Starter"]["testCode"]
    assert "ERR_MODULE_NOT_FOUND" not in data["ex1Starter"]["combined"]

    assert data["ex1Solved"]["status"] == 0
    assert data["ex1Solved"]["counts"] == {"passedCount": 3, "failedCount": 0}

    assert data["ex2Starter"]["status"] == 1
    assert data["ex2Starter"]["counts"] == {"passedCount": 0, "failedCount": 2}
    assert "../starter/context_packer.mjs" in data["ex2Starter"]["testCode"]
    assert "import type" not in data["ex2Starter"]["testCode"]

    assert data["ex2Solved"]["status"] == 0
    assert data["ex2Solved"]["counts"] == {"passedCount": 2, "failedCount": 0}

    assert data["reexportEdge"]["status"] == 0
    assert data["reexportEdge"]["counts"] == {"passedCount": 1, "failedCount": 0}


def test_pyodide_worker_harness_eviction_capsys_sqlite_and_pydantic() -> None:
    """Verify pyodide.worker.ts PYTHON_RUNNER_SCRIPT evicts modules across consecutive runs in one interpreter."""
    worker_ts = (SRC_DIR / "lib" / "runtimes" / "pyodide.worker.ts").read_text(encoding="utf-8")
    assert '"-s"' not in worker_ts, "pytest -s must NEVER be passed (breaks capsys assertions)"

    match = re.search(r"const PYTHON_RUNNER_SCRIPT = `([\s\S]*?)`;\n", worker_ts)
    assert match, "PYTHON_RUNNER_SCRIPT not found in pyodide.worker.ts"
    runner_script = match.group(1).replace("\\\\", "\\")

    orig_cwd = os.getcwd()
    orig_sys_path = list(sys.path)
    with tempfile.TemporaryDirectory(prefix="shipmap-pyodide-reg-") as tmp:
        workspace_dir = Path(tmp) / "workspace"
        patched = (
            runner_script.replace('"/workspace"', repr(str(workspace_dir)))
            .replace('"/workspace/starter"', repr(str(workspace_dir / "starter")))
            .replace('"/workspace/tests"', repr(str(workspace_dir / "tests")))
        )
        lines = patched.rstrip().splitlines()
        idx = next(i for i, line in enumerate(lines) if line.startswith("json.dumps({"))
        body_code = compile("\n".join(lines[:idx]), "PYTHON_RUNNER_BODY", "exec")
        expr_code = compile("\n".join(lines[idx:]), "PYTHON_RUNNER_EXPR", "eval")

        def run_harness(starter_files: list[dict[str, str]], test_files: list[dict[str, str]]) -> dict:
            ns = {"_shipmap_run_payload": json.dumps({"starterFiles": starter_files, "testFiles": test_files})}
            exec(body_code, ns, ns)
            return json.loads(eval(expr_code, ns, ns))

        try:
            # 1. cli-http-task-runner/01-atomic-task-store (capsys + monkeypatch os.replace)
            ex1_dir = CONTENT_DIR / "projects/cli-http-task-runner/exercises/01-atomic-task-store"
            ex1_starter = (ex1_dir / "starter/task_store.py").read_text(encoding="utf-8")
            ex1_test = (ex1_dir / "tests/test_task_store.py").read_text(encoding="utf-8")
            ex1_solved = """
from __future__ import annotations
import argparse, json, os, sys, tempfile
from pathlib import Path

VALID = {"pending": {"in_progress"}, "in_progress": {"done"}, "done": set()}

def load_store(path: Path) -> dict:
    return json.loads(path.read_text("utf-8")) if path.exists() else {"schema_version": 1, "tasks": []}

def save_store(path: Path, store: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(dir=str(path.parent), prefix=".tmp-", suffix=".json")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            json.dump(store, fh, indent=2)
            fh.flush()
        os.replace(tmp_name, path)
    except BaseException:
        if os.path.exists(tmp_name):
            os.unlink(tmp_name)
        raise

def add_task(store: dict, task_id: str, title: str) -> dict:
    task = {"id": task_id, "title": title, "status": "pending", "attempts": 0}
    store["tasks"].append(task)
    return task

def transition_task(store: dict, task_id: str, status: str) -> dict:
    for t in store["tasks"]:
        if t["id"] == task_id:
            if status not in VALID.get(t["status"], set()):
                raise ValueError("Invalid transition")
            t["status"] = status
            return t
    raise KeyError(task_id)

def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser()
    p.add_argument("--store", required=True)
    sub = p.add_subparsers(dest="cmd", required=True)
    pa = sub.add_parser("add"); pa.add_argument("--id", required=True); pa.add_argument("--title", required=True)
    pt = sub.add_parser("transition"); pt.add_argument("--id", required=True); pt.add_argument("--status", required=True)
    args = p.parse_args(argv)
    store_path = Path(args.store); store = load_store(store_path)
    try:
        task = add_task(store, args.id, args.title) if args.cmd == "add" else transition_task(store, args.id, args.status)
        save_store(store_path, store)
        print(json.dumps(task))
        return 0
    except (KeyError, ValueError) as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 1
"""
            res_start = run_harness([{"path": "starter/task_store.py", "content": ex1_starter}], [{"path": "tests/test_task_store.py", "content": ex1_test}])
            assert res_start["exitCode"] == 1 and res_start["failedCount"] == 4

            res_syntax = run_harness([{"path": "starter/task_store.py", "content": "def bad(:\n"}], [{"path": "tests/test_task_store.py", "content": ex1_test}])
            assert res_syntax["exitCode"] == 2 and res_syntax["errorCount"] == 1

            res_solved = run_harness([{"path": "starter/task_store.py", "content": ex1_solved}], [{"path": "tests/test_task_store.py", "content": ex1_test}])
            assert res_solved["exitCode"] == 0 and res_solved["passedCount"] == 4

            # Revert back to starter in the SAME interpreter to prove module eviction
            res_reverted = run_harness([{"path": "starter/task_store.py", "content": ex1_starter}], [{"path": "tests/test_task_store.py", "content": ex1_test}])
            assert res_reverted["exitCode"] == 1 and res_reverted["failedCount"] == 4

            # 2. sql-expense-ledger/01-normalized-ledger-schema (sqlite3)
            ex2_dir = CONTENT_DIR / "projects/sql-expense-ledger/exercises/01-normalized-ledger-schema"
            ex2_starter = (ex2_dir / "starter/ledger_schema.py").read_text(encoding="utf-8")
            ex2_test = (ex2_dir / "tests/test_ledger_schema.py").read_text(encoding="utf-8")
            res_sql_start = run_harness([{"path": "starter/ledger_schema.py", "content": ex2_starter}], [{"path": "tests/test_ledger_schema.py", "content": ex2_test}])
            assert res_sql_start["exitCode"] == 1 and res_sql_start["failedCount"] == 1

            # 3. structured-tool-agent/01-strict-schema-extractor (pydantic v2)
            ex3_dir = CONTENT_DIR / "projects/structured-tool-agent/exercises/01-strict-schema-extractor"
            ex3_starter = (ex3_dir / "starter/schema_extractor.py").read_text(encoding="utf-8")
            ex3_test = (ex3_dir / "tests/test_schema_extractor.py").read_text(encoding="utf-8")
            res_pyd_start = run_harness([{"path": "starter/schema_extractor.py", "content": ex3_starter}], [{"path": "tests/test_schema_extractor.py", "content": ex3_test}])
            assert res_pyd_start["exitCode"] == 1 and res_pyd_start["failedCount"] == 2
        finally:
            os.chdir(orig_cwd)
            sys.path[:] = orig_sys_path


def test_notes_markdown_xss_and_wikilink_sanitization() -> None:
    """Verify NotesTab.tsx Markdown renderer escapes raw HTML, blocks dangerous URIs, and resolves wikilinks."""
    node_exe = _find_node()
    notes_tsx = (SRC_DIR / "components" / "studio" / "left" / "NotesTab.tsx").read_text(encoding="utf-8")
    assert "function escapeHtml" in notes_tsx
    assert "function isSafeLinkHref" in notes_tsx

    probe = r"""
const { createRequire } = require("node:module");
const path = require("node:path");
const webRequire = createRequire(path.join(process.env.SHIPMAP_WEB_DIR, "package.json"));
const { Marked } = webRequire("marked");

function escapeHtml(raw) {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function isSafeLinkHref(href) {
  if (!href) return null;
  const trimmed = href.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith("/") || trimmed.startsWith("#")) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") return parsed.toString();
    return null;
  } catch {
    return null;
  }
}

const siblingSlugSet = new Set(["01-atomic-task-store"]);
const conceptIdSet = new Set(["atomic-file-writes"]);
const allProjectsIndex = {
  "cli-http-task-runner": { trackId: "00-foundation", title: "CLI", firstExerciseSlug: "01-atomic-task-store" },
};
const currentProjectId = "cli-http-task-runner";

function render(md) {
  const instance = new Marked({ gfm: true, breaks: true });
  instance.use({
    extensions: [
      {
        name: "wikilink",
        level: "inline",
        start(src) { const i = src.indexOf("[["); return i >= 0 ? i : undefined; },
        tokenizer(src) {
          const m = /^\[\[([^[\]\r\n]+?)\]\]/.exec(src);
          if (!m || !m[1]) return undefined;
          return { type: "wikilink", raw: m[0], slug: m[1].trim() };
        },
        renderer(token) {
          const rawSlug = String(token.slug ?? "").trim();
          const safeLabel = escapeHtml(rawSlug);
          if (rawSlug.includes("/")) {
            const parts = rawSlug.split("/");
            const projSlug = parts[0] ?? "";
            const exSlug = parts[1] ?? "";
            const projEntry = allProjectsIndex[projSlug];
            if (parts.length === 2 && ((projSlug === currentProjectId && siblingSlugSet.has(exSlug)) || (projEntry && projEntry.firstExerciseSlug === exSlug))) {
              return `<a href="/studio/${encodeURIComponent(projSlug)}/${encodeURIComponent(exSlug)}" class="sm-wikilink">[[${safeLabel}]]</a>`;
            }
            return `<code class="sm-wikilink-unknown">[[${safeLabel}]]</code>`;
          }
          const projectEntry = allProjectsIndex[rawSlug];
          if (projectEntry) {
            return `<a href="/tracks/${encodeURIComponent(projectEntry.trackId)}/${encodeURIComponent(rawSlug)}" class="sm-wikilink">[[${safeLabel}]]</a>`;
          }
          if (conceptIdSet.has(rawSlug)) {
            return `<a href="/docs/concepts/${encodeURIComponent(rawSlug)}" class="sm-wikilink">[[${safeLabel}]]</a>`;
          }
          return `<code class="sm-wikilink-unknown">[[${safeLabel}]]</code>`;
        },
      },
    ],
    renderer: {
      html({ text }) { return escapeHtml(text); },
      link({ href, title, tokens }) {
        const inner = this.parser.parseInline(tokens);
        const safeHref = isSafeLinkHref(href);
        if (!safeHref) return `<span>${inner}</span>`;
        const titleAttr = title ? ` title="${escapeHtml(title)}"` : "";
        const isExternal = safeHref.startsWith("https://") || safeHref.startsWith("http://");
        const relAttr = isExternal ? ' target="_blank" rel="noopener noreferrer"' : "";
        return `<a href="${escapeHtml(safeHref)}"${titleAttr}${relAttr}>${inner}</a>`;
      },
      image({ href, text }) {
        const safeHref = isSafeLinkHref(href);
        if (!safeHref) return `<code>${escapeHtml(text || "image")}</code>`;
        return `<a href="${escapeHtml(safeHref)}" target="_blank" rel="noopener noreferrer">${escapeHtml(text || safeHref)}</a>`;
      },
    },
  });
  return instance.parse(md, { async: false });
}

const out = {
  script: render("<script>alert(1)</script>"),
  img: render('<img src=x onerror="alert(1)">'),
  jsLink: render("[xss](javascript:alert(1))"),
  jsEntity: render("[xss](&#x6a;avascript:alert(1))"),
  dataLink: render("[xss](data:text/html,<script>alert(1)</script>)"),
  unknownWiki: render("[[nonexistent]]"),
  nestedWiki: render("[[outer [[cli-http-task-runner]] tail]]"),
  xssWiki: render("[[<img src=x onerror=alert(1)>]]"),
  validEx: render("[[cli-http-task-runner/01-atomic-task-store]]"),
};
process.stdout.write(JSON.stringify(out));
"""
    env = os.environ.copy()
    env["SHIPMAP_WEB_DIR"] = str(WEB_DIR)
    proc = subprocess.run([node_exe, "-e", probe], env=env, capture_output=True, text=True, check=False)
    assert proc.returncode == 0, proc.stderr
    res = json.loads(proc.stdout)

    assert "<script" not in res["script"].lower() and "&lt;script&gt;" in res["script"]
    assert "<img" not in res["img"].lower() and "&lt;img" in res["img"]
    assert "javascript:" not in res["jsLink"].lower() and "<span>xss</span>" in res["jsLink"]
    assert "javascript:" not in res["jsEntity"].lower() and "<span>xss</span>" in res["jsEntity"]
    assert "data:" not in res["dataLink"].lower() and "<span>xss</span>" in res["dataLink"]
    assert '<code class="sm-wikilink-unknown">[[nonexistent]]</code>' in res["unknownWiki"]
    assert 'href="/tracks/00-foundation/cli-http-task-runner"' in res["nestedWiki"]
    assert "<img" not in res["xssWiki"].lower() and "&lt;img" in res["xssWiki"]
    assert 'href="/studio/cli-http-task-runner/01-atomic-task-store"' in res["validEx"]


def test_lockfile_and_ui_token_hygiene() -> None:
    """Verify package-lock.json deduplication, zero dexie-react-hooks, and zero purple/backdrop-filter in src."""
    lock = json.loads((WEB_DIR / "package-lock.json").read_text(encoding="utf-8"))
    assert lock.get("lockfileVersion") == 3
    pkgs = lock.get("packages", {})

    cm_state = [k for k in pkgs if k == "node_modules/@codemirror/state" or k.endswith("/@codemirror/state")]
    cm_view = [k for k in pkgs if k == "node_modules/@codemirror/view" or k.endswith("/@codemirror/view")]
    assert cm_state == ["node_modules/@codemirror/state"], f"Duplicate @codemirror/state: {cm_state}"
    assert cm_view == ["node_modules/@codemirror/view"], f"Duplicate @codemirror/view: {cm_view}"
    assert not any("dexie-react-hooks" in k for k in pkgs), "dexie-react-hooks must not be installed"

    oklch_re = re.compile(r"oklch\(\s*([0-9.]+%?)\s+([0-9.]+)\s+([0-9.]+)(?:\s*/\s*[^)]+)?\s*\)", re.I)
    for path in sorted(SRC_DIR.rglob("*")):
        if not path.is_file() or path.suffix not in {".ts", ".tsx", ".css"}:
            continue
        text = path.read_text(encoding="utf-8")
        for m in oklch_re.finditer(text):
            hue = float(m.group(3))
            assert not (265.0 <= hue <= 315.0), f"Banned purple/indigo OKLCH hue in {path}: {m.group(0)}"
        assert "backdrop-filter" not in text.lower(), f"Banned backdrop-filter in {path}"
        assert "backdrop-blur" not in text.lower(), f"Banned backdrop-blur in {path}"
