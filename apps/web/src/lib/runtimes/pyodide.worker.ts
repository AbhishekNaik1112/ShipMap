/// <reference lib="esnext" />

export interface PyodideWorkerFileInput {
  path: string;
  content: string;
}

export interface PyodideWorkerRunRequest {
  type: "run";
  runId: string;
  indexURL: string;
  starterFiles: PyodideWorkerFileInput[];
  testFiles: PyodideWorkerFileInput[];
  packages: string[];
}

export interface PyodideTestCaseResult {
  nodeid: string;
  outcome: "passed" | "failed" | "error" | "skipped";
  durationMs: number;
  message?: string;
}

export interface PyodideWorkerRunResponse {
  type: "result";
  runId: string;
  status: "passed" | "failed" | "error";
  exitCode: number;
  passedCount: number;
  failedCount: number;
  errorCount: number;
  skippedCount: number;
  tests: PyodideTestCaseResult[];
  stdout: string;
  stderr: string;
  durationMs: number;
  errorMessage?: string;
}

type PyodideWorkerRequest = PyodideWorkerRunRequest;
type PyodideWorkerResponse = PyodideWorkerRunResponse;

interface PyodideInstance {
  loadPackage: (packages: string | string[]) => Promise<unknown>;
  setStdout: (options?: { batched?: (text: string) => void }) => void;
  setStderr: (options?: { batched?: (text: string) => void }) => void;
  globals: {
    set: (name: string, value: unknown) => void;
    delete: (name: string) => void;
  };
  runPythonAsync: (code: string) => Promise<unknown>;
}

interface WorkerScopeLike {
  addEventListener: (
    type: "message",
    listener: (event: MessageEvent<PyodideWorkerRequest>) => void
  ) => void;
  postMessage: (message: PyodideWorkerResponse) => void;
}

const workerSelf = globalThis as unknown as WorkerScopeLike;

let cachedIndexUrl: string | null = null;
let pyodidePromise: Promise<PyodideInstance> | null = null;
const loadedPackages = new Set<string>();

function normalizeIndexUrl(raw: string): string {
  const trimmed = raw.trim() || "https://cdn.jsdelivr.net/pyodide/v0.27.5/full/";
  return trimmed.endsWith("/") ? trimmed : `${trimmed}/`;
}

async function getPyodide(indexURL: string): Promise<PyodideInstance> {
  const normalized = normalizeIndexUrl(indexURL);
  if (!pyodidePromise || cachedIndexUrl !== normalized) {
    cachedIndexUrl = normalized;
    loadedPackages.clear();
    pyodidePromise = (async () => {
      const pyodideModule = (await import(
        /* webpackIgnore: true */ `${normalized}pyodide.mjs`
      )) as {
        loadPyodide: (options: { indexURL: string }) => Promise<PyodideInstance>;
      };
      return pyodideModule.loadPyodide({ indexURL: normalized });
    })();
  }

  try {
    return await pyodidePromise;
  } catch (err) {
    pyodidePromise = null;
    cachedIndexUrl = null;
    loadedPackages.clear();
    throw err;
  }
}

const PYTHON_RUNNER_SCRIPT = `
import importlib
import json
import linecache
import os
import shutil
import sys
import pytest

_payload = json.loads(_shipmap_run_payload)
_starter_files = _payload["starterFiles"]
_test_files = _payload["testFiles"]

_workspace_root = "/workspace"
_starter_root = "/workspace/starter"
_tests_root = "/workspace/tests"

def _candidate_module_names(rel_path, prefix):
    cleaned = rel_path.replace("\\\\", "/").lstrip("/")
    if cleaned.startswith(prefix):
        cleaned = cleaned[len(prefix):]
    names = set()
    if cleaned.endswith(".py"):
        mod = cleaned[:-3].replace("/", ".")
        if mod.endswith(".__init__"):
            mod = mod[:-9]
        if mod:
            names.add(mod)
            names.add(f"{prefix.rstrip('/')}.{mod}")
            top = mod.split(".")[0]
            if top:
                names.add(top)
    return names

_candidate_names = {"starter", "tests"}
for _f in _starter_files:
    _candidate_names |= _candidate_module_names(_f["path"], "starter/")
for _f in _test_files:
    _candidate_names |= _candidate_module_names(_f["path"], "tests/")

_real_workspace = os.path.realpath(_workspace_root)
for _mod_name in list(sys.modules.keys()):
    _mod = sys.modules.get(_mod_name)
    _mod_file = getattr(_mod, "__file__", None) or ""
    _should_evict = (
        _mod_name in _candidate_names
        or _mod_name.startswith("starter.")
        or _mod_name.startswith("tests.")
        or (
            isinstance(_mod_file, str)
            and (
                _mod_file.startswith(_workspace_root + "/")
                or _mod_file.startswith(_real_workspace + "/")
            )
        )
    )
    if _should_evict:
        sys.modules.pop(_mod_name, None)

importlib.invalidate_caches()
linecache.clearcache()

shutil.rmtree(_workspace_root, ignore_errors=True)
os.makedirs(_starter_root, exist_ok=True)
os.makedirs(_tests_root, exist_ok=True)
os.chdir(_workspace_root)

for _p in [_workspace_root, _starter_root]:
    while _p in sys.path:
        sys.path.remove(_p)
sys.path.insert(0, _workspace_root)
sys.path.insert(0, _starter_root)

def _strip_prefix(raw_path, prefix):
    norm = raw_path.replace("\\\\", "/").lstrip("/")
    if norm.startswith(prefix):
        norm = norm[len(prefix):]
    if ".." in norm.split("/"):
        raise ValueError(f"Unsafe path: {raw_path}")
    return norm

def _write_text(abs_path, content):
    parent = os.path.dirname(abs_path)
    if parent:
        os.makedirs(parent, exist_ok=True)
    with open(abs_path, "w", encoding="utf-8", newline="\\n") as fh:
        fh.write(content)

for _f in _starter_files:
    _rel = _strip_prefix(_f["path"], "starter/")
    _write_text(os.path.join(_starter_root, _rel), _f["content"])
    _write_text(os.path.join(_workspace_root, _rel), _f["content"])

_pytest_targets = []
for _f in _test_files:
    _rel = _strip_prefix(_f["path"], "tests/")
    _target_abs = os.path.join(_tests_root, _rel)
    _write_text(_target_abs, _f["content"])
    _pytest_targets.append(f"tests/{_rel}")

class _ShipMapResultCollector:
    def __init__(self):
        self.tests = []

    def pytest_collectreport(self, report):
        if report.failed:
            self.tests.append({
                "nodeid": report.nodeid or "collection",
                "outcome": "error",
                "durationMs": 0.0,
                "message": str(report.longrepr),
            })

    def pytest_runtest_logreport(self, report):
        if report.when == "call":
            self.tests.append({
                "nodeid": report.nodeid,
                "outcome": report.outcome,
                "durationMs": round(float(report.duration) * 1000.0, 2),
                "message": str(report.longrepr) if report.failed else "",
            })
        elif report.when in ("setup", "teardown") and report.failed:
            self.tests.append({
                "nodeid": f"{report.nodeid} ({report.when})",
                "outcome": "error",
                "durationMs": round(float(report.duration) * 1000.0, 2),
                "message": str(report.longrepr),
            })

_collector = _ShipMapResultCollector()
_exit_code = int(pytest.main(_pytest_targets + ["-v", "--tb=short"], plugins=[_collector]))

_passed = sum(1 for _t in _collector.tests if _t["outcome"] == "passed")
_failed = sum(1 for _t in _collector.tests if _t["outcome"] == "failed")
_errors = sum(1 for _t in _collector.tests if _t["outcome"] == "error")
_skipped = sum(1 for _t in _collector.tests if _t["outcome"] == "skipped")

json.dumps({
    "exitCode": _exit_code,
    "passedCount": _passed,
    "failedCount": _failed,
    "errorCount": _errors,
    "skippedCount": _skipped,
    "tests": _collector.tests,
})
`;

workerSelf.addEventListener("message", (event) => {
  const data = event.data;
  if (!data || data.type !== "run") {
    return;
  }

  void handleRun(data);
});

async function handleRun(req: PyodideWorkerRunRequest): Promise<void> {
  const startedAt = performance.now();
  const stdoutLines: string[] = [];
  const stderrLines: string[] = [];

  try {
    const pyodide = await getPyodide(req.indexURL);

    const requestedPackages = Array.from(
      new Set(["pytest", ...req.packages.filter((p) => p.trim().length > 0)])
    );
    const missingPackages = requestedPackages.filter(
      (pkg) => !loadedPackages.has(pkg)
    );
    if (missingPackages.length > 0) {
      await pyodide.loadPackage(missingPackages);
      for (const pkg of missingPackages) {
        loadedPackages.add(pkg);
      }
    }

    pyodide.setStdout({
      batched: (text: string) => {
        stdoutLines.push(text);
      },
    });
    pyodide.setStderr({
      batched: (text: string) => {
        stderrLines.push(text);
      },
    });

    pyodide.globals.set(
      "_shipmap_run_payload",
      JSON.stringify({
        starterFiles: req.starterFiles,
        testFiles: req.testFiles,
      })
    );

    let rawResult: unknown;
    try {
      rawResult = await pyodide.runPythonAsync(PYTHON_RUNNER_SCRIPT);
    } finally {
      try {
        pyodide.globals.delete("_shipmap_run_payload");
      } catch {
        // ignore cleanup error
      }
      pyodide.setStdout();
      pyodide.setStderr();
    }

    const parsed = JSON.parse(String(rawResult)) as {
      exitCode: number;
      passedCount: number;
      failedCount: number;
      errorCount: number;
      skippedCount: number;
      tests: PyodideTestCaseResult[];
    };

    const durationMs = Math.round(performance.now() - startedAt);
    const status: PyodideWorkerRunResponse["status"] =
      parsed.exitCode === 0 && parsed.failedCount === 0 && parsed.errorCount === 0
        ? "passed"
        : parsed.errorCount > 0 && parsed.failedCount === 0 && parsed.passedCount === 0
          ? "error"
          : parsed.exitCode > 1 && parsed.failedCount === 0
            ? "error"
            : "failed";

    workerSelf.postMessage({
      type: "result",
      runId: req.runId,
      status,
      exitCode: parsed.exitCode,
      passedCount: parsed.passedCount,
      failedCount: parsed.failedCount,
      errorCount: parsed.errorCount,
      skippedCount: parsed.skippedCount,
      tests: parsed.tests,
      stdout: stdoutLines.join("\n"),
      stderr: stderrLines.join("\n"),
      durationMs,
    });
  } catch (err) {
    const durationMs = Math.round(performance.now() - startedAt);
    const errorMessage =
      err instanceof Error ? err.message : "Pyodide execution failed.";
    workerSelf.postMessage({
      type: "result",
      runId: req.runId,
      status: "error",
      exitCode: 1,
      passedCount: 0,
      failedCount: 0,
      errorCount: 1,
      skippedCount: 0,
      tests: [],
      stdout: stdoutLines.join("\n"),
      stderr: stderrLines.join("\n"),
      durationMs,
      errorMessage,
    });
  }
}
