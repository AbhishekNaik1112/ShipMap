"""Black-box acceptance and regression tests for Focus Studio content & runtime mappings."""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import tempfile
from pathlib import Path

import pytest
import yaml

REPO_ROOT = Path(__file__).resolve().parent.parent
CONTENT_DIR = REPO_ROOT / "content"
WEB_DIR = REPO_ROOT / "apps" / "web"
LIB_DIR = WEB_DIR / "src" / "lib"

EXPECTED_RUNTIME_MATRIX: dict[tuple[str, str], dict[str, object]] = {
    ("cli-http-task-runner", "01-atomic-task-store"): {
        "primary": "pyodide",
        "supportsPyodide": True,
        "supportsPGlite": False,
        "supportsWebContainer": False,
        "supportsLocalCli": False,
        "requiredPythonPackages": ["pytest"],
    },
    ("cli-http-task-runner", "02-resilient-http-client"): {
        "primary": "pyodide",
        "supportsPyodide": True,
        "supportsPGlite": False,
        "supportsWebContainer": False,
        "supportsLocalCli": False,
        "requiredPythonPackages": ["pytest"],
    },
    ("cli-http-task-runner", "03-circuit-breaker-runner"): {
        "primary": "pyodide",
        "supportsPyodide": True,
        "supportsPGlite": False,
        "supportsWebContainer": False,
        "supportsLocalCli": False,
        "requiredPythonPackages": ["pytest"],
    },
    ("sql-expense-ledger", "01-normalized-ledger-schema"): {
        "primary": "pyodide",
        "supportsPyodide": True,
        "supportsPGlite": True,
        "supportsWebContainer": False,
        "supportsLocalCli": False,
        "requiredPythonPackages": ["pytest", "sqlite3"],
    },
    ("sql-expense-ledger", "02-forward-migration-runner"): {
        "primary": "pyodide",
        "supportsPyodide": True,
        "supportsPGlite": True,
        "supportsWebContainer": False,
        "supportsLocalCli": False,
        "requiredPythonPackages": ["pytest", "sqlite3"],
    },
    ("sql-expense-ledger", "03-indexed-ledger-queries"): {
        "primary": "pyodide",
        "supportsPyodide": True,
        "supportsPGlite": True,
        "supportsWebContainer": False,
        "supportsLocalCli": False,
        "requiredPythonPackages": ["pytest", "sqlite3"],
    },
    ("grounded-hybrid-rag", "01-bm25-passage-chunker"): {
        "primary": "pyodide",
        "supportsPyodide": True,
        "supportsPGlite": False,
        "supportsWebContainer": False,
        "supportsLocalCli": True,
        "requiredPythonPackages": ["pytest"],
    },
    ("grounded-hybrid-rag", "02-hybrid-rrf-retriever"): {
        "primary": "pyodide",
        "supportsPyodide": True,
        "supportsPGlite": False,
        "supportsWebContainer": False,
        "supportsLocalCli": True,
        "requiredPythonPackages": ["pytest"],
    },
    ("grounded-hybrid-rag", "03-citation-entailment-verifier"): {
        "primary": "pyodide",
        "supportsPyodide": True,
        "supportsPGlite": False,
        "supportsWebContainer": False,
        "supportsLocalCli": True,
        "requiredPythonPackages": ["pytest"],
    },
    ("structured-tool-agent", "01-strict-schema-extractor"): {
        "primary": "pyodide",
        "supportsPyodide": True,
        "supportsPGlite": False,
        "supportsWebContainer": False,
        "supportsLocalCli": True,
        "requiredPythonPackages": ["pytest", "pydantic"],
    },
    ("structured-tool-agent", "02-tool-allowlist-dispatcher"): {
        "primary": "pyodide",
        "supportsPyodide": True,
        "supportsPGlite": False,
        "supportsWebContainer": False,
        "supportsLocalCli": True,
        "requiredPythonPackages": ["pytest", "pydantic"],
    },
    ("structured-tool-agent", "03-bounded-react-loop"): {
        "primary": "pyodide",
        "supportsPyodide": True,
        "supportsPGlite": False,
        "supportsWebContainer": False,
        "supportsLocalCli": True,
        "requiredPythonPackages": ["pytest"],
    },
    ("mcp-spec-to-pr-pipeline", "01-mcp-repo-server"): {
        "primary": "webcontainer",
        "supportsPyodide": False,
        "supportsPGlite": False,
        "supportsWebContainer": True,
        "supportsLocalCli": True,
        "requiredPythonPackages": [],
    },
    ("mcp-spec-to-pr-pipeline", "02-spec-context-packer"): {
        "primary": "webcontainer",
        "supportsPyodide": False,
        "supportsPGlite": False,
        "supportsWebContainer": True,
        "supportsLocalCli": True,
        "requiredPythonPackages": [],
    },
    ("mcp-spec-to-pr-pipeline", "03-test-gated-diff-auditor"): {
        "primary": "pyodide",
        "supportsPyodide": True,
        "supportsPGlite": False,
        "supportsWebContainer": False,
        "supportsLocalCli": True,
        "requiredPythonPackages": ["pytest"],
    },
    ("calibrated-llm-judge", "01-pairwise-bias-audit"): {
        "primary": "pyodide",
        "supportsPyodide": True,
        "supportsPGlite": False,
        "supportsWebContainer": False,
        "supportsLocalCli": True,
        "requiredPythonPackages": ["pytest"],
    },
    ("calibrated-llm-judge", "02-cohens-kappa-calibrator"): {
        "primary": "pyodide",
        "supportsPyodide": True,
        "supportsPGlite": False,
        "supportsWebContainer": False,
        "supportsLocalCli": True,
        "requiredPythonPackages": ["pytest"],
    },
    ("calibrated-llm-judge", "03-leakage-canary-scanner"): {
        "primary": "pyodide",
        "supportsPyodide": True,
        "supportsPGlite": False,
        "supportsWebContainer": False,
        "supportsLocalCli": True,
        "requiredPythonPackages": ["pytest"],
    },
    ("deterministic-coding-eval", "01-task-trial-schema"): {
        "primary": "pyodide",
        "supportsPyodide": True,
        "supportsPGlite": False,
        "supportsWebContainer": False,
        "supportsLocalCli": True,
        "requiredPythonPackages": ["pytest", "pydantic"],
    },
    ("deterministic-coding-eval", "02-isolated-subprocess-grader"): {
        "primary": "local_cli",
        "supportsPyodide": False,
        "supportsPGlite": False,
        "supportsWebContainer": False,
        "supportsLocalCli": True,
        "requiredPythonPackages": ["pytest"],
    },
    ("deterministic-coding-eval", "03-pass-at-k-reporter"): {
        "primary": "pyodide",
        "supportsPyodide": True,
        "supportsPGlite": False,
        "supportsWebContainer": False,
        "supportsLocalCli": True,
        "requiredPythonPackages": ["pytest"],
    },
    ("rate-limiter-circuit-breaker", "01-token-bucket-limiter"): {
        "primary": "pyodide",
        "supportsPyodide": True,
        "supportsPGlite": False,
        "supportsWebContainer": False,
        "supportsLocalCli": True,
        "requiredPythonPackages": ["pytest"],
    },
    ("rate-limiter-circuit-breaker", "02-sliding-window-counter"): {
        "primary": "pyodide",
        "supportsPyodide": True,
        "supportsPGlite": False,
        "supportsWebContainer": False,
        "supportsLocalCli": True,
        "requiredPythonPackages": ["pytest"],
    },
    ("rate-limiter-circuit-breaker", "03-adaptive-concurrency-breaker"): {
        "primary": "pyodide",
        "supportsPyodide": True,
        "supportsPGlite": False,
        "supportsWebContainer": False,
        "supportsLocalCli": True,
        "requiredPythonPackages": ["pytest"],
    },
    ("accessible-headless-primitives", "01-dialog-focus-state-machine"): {
        "primary": "webcontainer",
        "supportsPyodide": False,
        "supportsPGlite": False,
        "supportsWebContainer": True,
        "supportsLocalCli": True,
        "requiredPythonPackages": [],
    },
    ("accessible-headless-primitives", "02-aria-combobox-navigation"): {
        "primary": "webcontainer",
        "supportsPyodide": False,
        "supportsPGlite": False,
        "supportsWebContainer": True,
        "supportsLocalCli": True,
        "requiredPythonPackages": [],
    },
    ("accessible-headless-primitives", "03-roving-tabindex-listbox"): {
        "primary": "webcontainer",
        "supportsPyodide": False,
        "supportsPGlite": False,
        "supportsWebContainer": True,
        "supportsLocalCli": True,
        "requiredPythonPackages": [],
    },
    ("idempotent-payments-webhooks", "01-idempotency-key-ledger"): {
        "primary": "pyodide",
        "supportsPyodide": True,
        "supportsPGlite": True,
        "supportsWebContainer": False,
        "supportsLocalCli": True,
        "requiredPythonPackages": ["pytest"],
    },
    ("idempotent-payments-webhooks", "02-transactional-outbox-worker"): {
        "primary": "pyodide",
        "supportsPyodide": True,
        "supportsPGlite": True,
        "supportsWebContainer": False,
        "supportsLocalCli": True,
        "requiredPythonPackages": ["pytest"],
    },
    ("idempotent-payments-webhooks", "03-hmac-webhook-verifier"): {
        "primary": "pyodide",
        "supportsPyodide": True,
        "supportsPGlite": False,
        "supportsWebContainer": False,
        "supportsLocalCli": True,
        "requiredPythonPackages": ["pytest"],
    },
    ("multi-tenant-rbac-tracker", "01-tenant-rbac-policy-guard"): {
        "primary": "webcontainer",
        "supportsPyodide": False,
        "supportsPGlite": False,
        "supportsWebContainer": True,
        "supportsLocalCli": True,
        "requiredPythonPackages": [],
    },
    ("multi-tenant-rbac-tracker", "02-sse-optimistic-event-log"): {
        "primary": "webcontainer",
        "supportsPyodide": False,
        "supportsPGlite": False,
        "supportsWebContainer": True,
        "supportsLocalCli": True,
        "requiredPythonPackages": [],
    },
    ("multi-tenant-rbac-tracker", "03-idempotent-usage-meter"): {
        "primary": "pyodide",
        "supportsPyodide": True,
        "supportsPGlite": False,
        "supportsWebContainer": False,
        "supportsLocalCli": True,
        "requiredPythonPackages": ["pytest"],
    },
    ("contract-property-e2e-harness", "01-openapi-schema-contract-checker"): {
        "primary": "pyodide",
        "supportsPyodide": True,
        "supportsPGlite": False,
        "supportsWebContainer": False,
        "supportsLocalCli": True,
        "requiredPythonPackages": ["pytest"],
    },
    ("contract-property-e2e-harness", "02-property-based-invariant-fuzzer"): {
        "primary": "pyodide",
        "supportsPyodide": True,
        "supportsPGlite": False,
        "supportsWebContainer": False,
        "supportsLocalCli": True,
        "requiredPythonPackages": ["pytest"],
    },
    ("contract-property-e2e-harness", "03-resilient-network-mock-har"): {
        "primary": "webcontainer",
        "supportsPyodide": False,
        "supportsPGlite": False,
        "supportsWebContainer": True,
        "supportsLocalCli": True,
        "requiredPythonPackages": [],
    },
    ("blue-green-slo-pipeline", "01-readiness-drain-controller"): {
        "primary": "local_cli",
        "supportsPyodide": True,
        "supportsPGlite": False,
        "supportsWebContainer": False,
        "supportsLocalCli": True,
        "requiredPythonPackages": ["pytest"],
    },
    ("blue-green-slo-pipeline", "02-slo-burn-rate-calculator"): {
        "primary": "local_cli",
        "supportsPyodide": True,
        "supportsPGlite": False,
        "supportsWebContainer": False,
        "supportsLocalCli": True,
        "requiredPythonPackages": ["pytest"],
    },
    ("blue-green-slo-pipeline", "03-dockerfile-stage-auditor"): {
        "primary": "local_cli",
        "supportsPyodide": True,
        "supportsPGlite": False,
        "supportsWebContainer": False,
        "supportsLocalCli": True,
        "requiredPythonPackages": ["pytest"],
    },
    ("kv-ttl-cache-store", "01-ttl-expiry-kv-store"): {
        "primary": "pyodide",
        "supportsPyodide": True,
        "supportsPGlite": False,
        "supportsWebContainer": False,
        "supportsLocalCli": True,
        "requiredPythonPackages": ["pytest"],
    },
    ("kv-ttl-cache-store", "02-bounded-lru-eviction"): {
        "primary": "pyodide",
        "supportsPyodide": True,
        "supportsPGlite": False,
        "supportsWebContainer": False,
        "supportsLocalCli": True,
        "requiredPythonPackages": ["pytest"],
    },
    ("kv-ttl-cache-store", "03-cache-stats-snapshot-flush"): {
        "primary": "pyodide",
        "supportsPyodide": True,
        "supportsPGlite": False,
        "supportsWebContainer": False,
        "supportsLocalCli": True,
        "requiredPythonPackages": ["pytest"],
    },
    ("accessible-form-keyboard-menu", "01-semantic-form-validation-aria"): {
        "primary": "webcontainer",
        "supportsPyodide": False,
        "supportsPGlite": False,
        "supportsWebContainer": True,
        "supportsLocalCli": True,
        "requiredPythonPackages": [],
    },
    ("accessible-form-keyboard-menu", "02-keyboard-disclosure-menu"): {
        "primary": "webcontainer",
        "supportsPyodide": False,
        "supportsPGlite": False,
        "supportsWebContainer": True,
        "supportsLocalCli": True,
        "requiredPythonPackages": [],
    },
    ("accessible-form-keyboard-menu", "03-skip-link-landmark-audit"): {
        "primary": "webcontainer",
        "supportsPyodide": False,
        "supportsPGlite": False,
        "supportsWebContainer": True,
        "supportsLocalCli": True,
        "requiredPythonPackages": [],
    },
    ("restful-notes-validation-api", "01-request-schema-error-envelope"): {
        "primary": "pyodide",
        "supportsPyodide": True,
        "supportsPGlite": False,
        "supportsWebContainer": False,
        "supportsLocalCli": True,
        "requiredPythonPackages": ["pytest"],
    },
    ("restful-notes-validation-api", "02-cursor-paginated-notes-router"): {
        "primary": "pyodide",
        "supportsPyodide": True,
        "supportsPGlite": False,
        "supportsWebContainer": False,
        "supportsLocalCli": True,
        "requiredPythonPackages": ["pytest"],
    },
    ("restful-notes-validation-api", "03-etag-conditional-updates"): {
        "primary": "pyodide",
        "supportsPyodide": True,
        "supportsPGlite": False,
        "supportsWebContainer": False,
        "supportsLocalCli": True,
        "requiredPythonPackages": ["pytest"],
    },
    ("typed-fullstack-task-board", "01-shared-task-dto-contract"): {
        "primary": "webcontainer",
        "supportsPyodide": False,
        "supportsPGlite": False,
        "supportsWebContainer": True,
        "supportsLocalCli": True,
        "requiredPythonPackages": [],
    },
    ("typed-fullstack-task-board", "02-url-query-filter-serializer"): {
        "primary": "webcontainer",
        "supportsPyodide": False,
        "supportsPGlite": False,
        "supportsWebContainer": True,
        "supportsLocalCli": True,
        "requiredPythonPackages": [],
    },
    ("typed-fullstack-task-board", "03-optimistic-mutation-rollback"): {
        "primary": "webcontainer",
        "supportsPyodide": False,
        "supportsPGlite": False,
        "supportsWebContainer": True,
        "supportsLocalCli": True,
        "requiredPythonPackages": [],
    },
    ("structured-prompt-json-validator", "01-prompt-template-renderer"): {
        "primary": "pyodide",
        "supportsPyodide": True,
        "supportsPGlite": False,
        "supportsWebContainer": False,
        "supportsLocalCli": True,
        "requiredPythonPackages": ["pytest"],
    },
    ("structured-prompt-json-validator", "02-json-fence-repair-validator"): {
        "primary": "pyodide",
        "supportsPyodide": True,
        "supportsPGlite": False,
        "supportsWebContainer": False,
        "supportsLocalCli": True,
        "requiredPythonPackages": ["pytest", "pydantic"],
    },
    ("structured-prompt-json-validator", "03-token-budget-truncator"): {
        "primary": "pyodide",
        "supportsPyodide": True,
        "supportsPGlite": False,
        "supportsWebContainer": False,
        "supportsLocalCli": True,
        "requiredPythonPackages": ["pytest"],
    },
    ("spec-repo-context-checklist", "01-deterministic-repo-file-tree"): {
        "primary": "pyodide",
        "supportsPyodide": True,
        "supportsPGlite": False,
        "supportsWebContainer": False,
        "supportsLocalCli": True,
        "requiredPythonPackages": ["pytest"],
    },
    ("spec-repo-context-checklist", "02-spec-acceptance-checklist-parser"): {
        "primary": "pyodide",
        "supportsPyodide": True,
        "supportsPGlite": False,
        "supportsWebContainer": False,
        "supportsLocalCli": True,
        "requiredPythonPackages": ["pytest"],
    },
    ("spec-repo-context-checklist", "03-unified-diff-scope-checker"): {
        "primary": "pyodide",
        "supportsPyodide": True,
        "supportsPGlite": False,
        "supportsWebContainer": False,
        "supportsLocalCli": True,
        "requiredPythonPackages": ["pytest"],
    },
    ("golden-dataset-unit-grader", "01-golden-jsonl-case-loader"): {
        "primary": "pyodide",
        "supportsPyodide": True,
        "supportsPGlite": False,
        "supportsWebContainer": False,
        "supportsLocalCli": True,
        "requiredPythonPackages": ["pytest"],
    },
    ("golden-dataset-unit-grader", "02-exact-json-match-grader"): {
        "primary": "pyodide",
        "supportsPyodide": True,
        "supportsPGlite": False,
        "supportsWebContainer": False,
        "supportsLocalCli": True,
        "requiredPythonPackages": ["pytest"],
    },
    ("golden-dataset-unit-grader", "03-eval-run-summary-comparator"): {
        "primary": "pyodide",
        "supportsPyodide": True,
        "supportsPGlite": False,
        "supportsWebContainer": False,
        "supportsLocalCli": True,
        "requiredPythonPackages": ["pytest"],
    },
    ("risk-based-smoke-test-suite", "01-risk-matrix-test-prioritizer"): {
        "primary": "pyodide",
        "supportsPyodide": True,
        "supportsPGlite": False,
        "supportsWebContainer": False,
        "supportsLocalCli": True,
        "requiredPythonPackages": ["pytest"],
    },
    ("risk-based-smoke-test-suite", "02-hermetic-fixture-factory"): {
        "primary": "pyodide",
        "supportsPyodide": True,
        "supportsPGlite": False,
        "supportsWebContainer": False,
        "supportsLocalCli": True,
        "requiredPythonPackages": ["pytest"],
    },
    ("risk-based-smoke-test-suite", "03-api-smoke-contract-assertions"): {
        "primary": "pyodide",
        "supportsPyodide": True,
        "supportsPGlite": False,
        "supportsWebContainer": False,
        "supportsLocalCli": True,
        "requiredPythonPackages": ["pytest"],
    },
    ("container-health-config-metrics", "01-twelve-factor-env-validator"): {
        "primary": "pyodide",
        "supportsPyodide": True,
        "supportsPGlite": False,
        "supportsWebContainer": False,
        "supportsLocalCli": True,
        "requiredPythonPackages": ["pytest"],
    },
    ("container-health-config-metrics", "02-healthcheck-dependency-probe"): {
        "primary": "pyodide",
        "supportsPyodide": True,
        "supportsPGlite": False,
        "supportsWebContainer": False,
        "supportsLocalCli": True,
        "requiredPythonPackages": ["pytest"],
    },
    ("container-health-config-metrics", "03-structured-json-log-metrics"): {
        "primary": "pyodide",
        "supportsPyodide": True,
        "supportsPGlite": False,
        "supportsWebContainer": False,
        "supportsLocalCli": True,
        "requiredPythonPackages": ["pytest"],
    },
}


def _load_yaml(path: Path) -> dict:
    with path.open("r", encoding="utf-8") as fh:
        return yaml.safe_load(fh)


@pytest.fixture(scope="module")
def compiled_studio_content() -> dict[str, object]:
    """Compile apps/web/src/lib/{content,studio-content}.ts once and run Node inspection."""
    node_exe = shutil.which("node")
    assert node_exe, "Node.js executable must be available to verify studio-content.ts"
    ts_module = WEB_DIR / "node_modules" / "typescript" / "lib" / "typescript.js"
    assert ts_module.is_file(), f"TypeScript compiler missing at {ts_module}"

    with tempfile.TemporaryDirectory(prefix="shipmap-studio-test-") as tmp:
        tmp_dir = Path(tmp)
        build_and_probe = tmp_dir / "probe_studio.cjs"
        build_and_probe.write_text(
            r"""
const fs = require("node:fs");
const path = require("node:path");
const { createRequire } = require("node:module");

const webDir = process.env.SHIPMAP_WEB_DIR;
const libDir = process.env.SHIPMAP_LIB_DIR;
const outDir = process.env.SHIPMAP_OUT_DIR;

const webRequire = createRequire(path.join(webDir, "package.json"));
const ts = webRequire("typescript");

for (const name of ["types.ts", "content.ts", "studio-types.ts", "studio-content.ts"]) {
  const srcPath = path.join(libDir, name);
  const source = fs.readFileSync(srcPath, "utf8");
  const result = ts.transpileModule(source, {
    fileName: srcPath,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
      strict: true,
    },
  });
  fs.writeFileSync(path.join(outDir, name.replace(/\.ts$/, ".js")), result.outputText, "utf8");
}

// Resolve js-yaml and marked from apps/web/node_modules inside compiled files
const preResolvedDeps = {
  "js-yaml": webRequire.resolve("js-yaml"),
  "marked": webRequire.resolve("marked"),
};
const Module = require("node:module");
const origResolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, isMain, options) {
  if (Object.prototype.hasOwnProperty.call(preResolvedDeps, request)) {
    return preResolvedDeps[request];
  }
  return origResolve.call(this, request, parent, isMain, options);
};

const studio = require(path.join(outDir, "studio-content.js"));

const indexEntries = studio.getAllStudioIndexEntries();
const bundles = {};
for (const entry of indexEntries) {
  const key = `${entry.project.id}/${entry.exercise.slug}`;
  const bundle = studio.getExerciseStudioBundle(entry.project.id, entry.exercise.slug);
  // Assert JSON-serializability (no Map/Set instances)
  const roundTripped = JSON.parse(JSON.stringify(bundle));
  bundles[key] = roundTripped;
}

const invalidProject = studio.getExerciseStudioBundle("nonexistent-project", "01-foo");
const invalidExercise = studio.getExerciseStudioBundle("cli-http-task-runner", "99-missing");

const baseDir = path.join(outDir, "sandbox-base");
fs.mkdirSync(path.join(baseDir, "nested"), { recursive: true });
const validContained = studio.resolveContainedPath(baseDir, "nested/ok.py");

const traversalInputs = [
  "",
  ".",
  "..",
  "../outside.py",
  "nested/../../outside.py",
  "/etc/passwd",
  "\\Windows\\System32\\drivers\\etc\\hosts",
  "C:\\temp\\evil.py",
  "nested//double.py",
];
const traversalResults = traversalInputs.map((input) => {
  try {
    studio.resolveContainedPath(baseDir, input);
    return { input, rejected: false };
  } catch (err) {
    return { input, rejected: true, message: String(err && err.message ? err.message : err) };
  }
});

process.stdout.write(
  JSON.stringify({
    indexCount: indexEntries.length,
    indexKeys: indexEntries.map((e) => `${e.project.id}/${e.exercise.slug}`),
    bundles,
    invalidProject,
    invalidExercise,
    validContained,
    traversalResults,
  })
);
""",
            encoding="utf-8",
        )

        env = os.environ.copy()
        env["SHIPMAP_CONTENT_DIR"] = str(CONTENT_DIR)
        env["SHIPMAP_WEB_DIR"] = str(WEB_DIR)
        env["SHIPMAP_LIB_DIR"] = str(LIB_DIR)
        env["SHIPMAP_OUT_DIR"] = str(tmp_dir)

        proc = subprocess.run(
            [node_exe, str(build_and_probe)],
            cwd=REPO_ROOT,
            env=env,
            capture_output=True,
            text=True,
            check=False,
        )
        assert proc.returncode == 0, (
            f"Node probe for studio-content.ts failed:\nSTDOUT:\n{proc.stdout}\nSTDERR:\n{proc.stderr}"
        )
        return json.loads(proc.stdout)


def test_all_exercises_have_non_empty_starter_and_test_files_on_disk() -> None:
    expected_project_count = len({p for (p, _) in EXPECTED_RUNTIME_MATRIX})
    expected_exercise_count = len(EXPECTED_RUNTIME_MATRIX)

    project_dirs = sorted(
        p for p in (CONTENT_DIR / "projects").iterdir() if p.is_dir()
    )
    assert len(project_dirs) == expected_project_count

    discovered_keys: set[tuple[str, str]] = set()
    for proj_dir in project_dirs:
        proj = _load_yaml(proj_dir / "project.yaml")
        for ex_slug in proj["exercises"]:
            ex_dir = proj_dir / "exercises" / ex_slug
            ex = _load_yaml(ex_dir / "exercise.yaml")
            assert ex["starter_files"], f"{proj['id']}/{ex_slug} missing starter_files"
            assert ex["test_files"], f"{proj['id']}/{ex_slug} missing test_files"

            for rel in ex["starter_files"]:
                f_path = ex_dir / "starter" / rel
                assert f_path.is_file(), f"Missing starter file: {f_path}"
                assert f_path.read_text(encoding="utf-8").strip(), f"Empty starter file: {f_path}"

            for rel in ex["test_files"]:
                f_path = ex_dir / "tests" / rel
                assert f_path.is_file(), f"Missing test file: {f_path}"
                assert f_path.read_text(encoding="utf-8").strip(), f"Empty test file: {f_path}"

            discovered_keys.add((proj["id"], ex_slug))

    assert len(discovered_keys) == expected_exercise_count
    assert discovered_keys == set(EXPECTED_RUNTIME_MATRIX.keys())


def test_studio_index_covers_all_exercises(
    compiled_studio_content: dict[str, object],
) -> None:
    assert compiled_studio_content["indexCount"] == len(EXPECTED_RUNTIME_MATRIX)
    keys = set(compiled_studio_content["indexKeys"])  # type: ignore[arg-type]
    expected = {f"{p}/{e}" for (p, e) in EXPECTED_RUNTIME_MATRIX}
    assert keys == expected


def test_studio_bundles_and_readonly_flags_for_all_exercises(
    compiled_studio_content: dict[str, object],
) -> None:
    books_yaml = _load_yaml(CONTENT_DIR / "sources" / "books.yaml")
    expected_book_ids = {
        s["id"] for s in books_yaml["sources"] if s["type"] == "book"
    }
    assert len(expected_book_ids) >= 1

    bundles: dict[str, dict] = compiled_studio_content["bundles"]  # type: ignore[assignment]
    expected_project_count = len({p for (p, _) in EXPECTED_RUNTIME_MATRIX})
    assert len(bundles) == len(EXPECTED_RUNTIME_MATRIX)

    for (project_id, exercise_slug), expected_runtime in EXPECTED_RUNTIME_MATRIX.items():
        key = f"{project_id}/{exercise_slug}"
        bundle = bundles[key]
        assert bundle is not None

        # Files inventory & readOnly separation
        files = bundle["files"]
        starter_files = [f for f in files if f["role"] == "starter"]
        test_files = [f for f in files if f["role"] == "test"]
        assert len(starter_files) >= 1, f"{key} has no starter files"
        assert len(test_files) >= 1, f"{key} has no test files"

        for f in starter_files:
            assert f["path"].startswith("starter/")
            assert f["readOnly"] is False
            assert f["content"].strip() != ""
            assert f["language"] in {"python", "typescript", "sql", "json", "markdown", "text"}

        for f in test_files:
            assert f["path"].startswith("tests/")
            assert f["readOnly"] is True
            assert f["content"].strip() != ""
            assert f["language"] in {"python", "typescript", "sql", "json", "markdown", "text"}

        # JSON-serializable allProjectsIndex & books
        projects_index = bundle["allProjectsIndex"]
        assert isinstance(projects_index, dict)
        assert len(projects_index) == expected_project_count
        assert project_id in projects_index
        assert projects_index[project_id]["trackId"] == bundle["track"]["id"]
        assert projects_index[project_id]["firstExerciseSlug"]

        bundle_book_ids = {b["id"] for b in bundle["allBooks"]}
        assert bundle_book_ids == expected_book_ids

        # Sibling exercises ordering
        siblings = bundle["siblingExercises"]
        orders = [s["order"] for s in siblings]
        assert orders == sorted(orders)
        assert any(s["slug"] == exercise_slug for s in siblings)

        # Runtime capabilities
        runtime = bundle["runtime"]
        for field, expected_val in expected_runtime.items():
            assert runtime[field] == expected_val, (
                f"{key} runtime.{field}: expected {expected_val!r}, got {runtime[field]!r}"
            )
        if project_id == "deterministic-coding-eval" and exercise_slug == "02-isolated-subprocess-grader":
            assert runtime.get("pyodideLimitationNote")
            assert "subprocess" in runtime["pyodideLimitationNote"].lower()


def test_invalid_bundle_lookups_return_null(
    compiled_studio_content: dict[str, object],
) -> None:
    assert compiled_studio_content["invalidProject"] is None
    assert compiled_studio_content["invalidExercise"] is None


def test_path_traversal_rejection(
    compiled_studio_content: dict[str, object],
) -> None:
    assert str(compiled_studio_content["validContained"]).endswith(
        os.path.join("sandbox-base", "nested", "ok.py")
    )
    results: list[dict] = compiled_studio_content["traversalResults"]  # type: ignore[assignment]
    for item in results:
        assert item["rejected"] is True, f"Unsafe path was NOT rejected: {item['input']!r}"
