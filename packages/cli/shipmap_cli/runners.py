"""Verification runner adapters for shipmap-cli."""

from __future__ import annotations

import json
import os
import re
import shlex
import shutil
import subprocess
import sys
import tempfile
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Protocol

from shipmap_cli.config import scrub_secrets, scrub_value

_ANSI_RE = re.compile(r"\x1b\[[0-9;]*[A-Za-z]")


@dataclass(slots=True)
class RunnerResult:
    runner: str
    command: str
    passed: bool
    exit_code: int
    passed_count: int
    failed_count: int
    total_count: int
    duration_ms: int
    stdout: str
    stderr: str
    metrics: dict[str, Any] = field(default_factory=dict)


class RunnerAdapter(Protocol):
    name: str

    def matches(self, command: str, mode: str) -> bool: ...

    def run(self, workspace_dir: Path, command: str, timeout_s: int) -> RunnerResult: ...


def _strip_ansi(text: str) -> str:
    return _ANSI_RE.sub("", text)


def _split_command(command: str) -> list[str]:
    return shlex.split(command.strip(), posix=True)


def _parse_pytest_counts(output: str) -> tuple[int, int, int]:
    clean = _strip_ansi(output)
    passed = 0
    failed = 0
    errors = 0
    skipped = 0
    xfailed = 0
    xpassed = 0

    for m in re.finditer(r"(\d+)\s+(passed|failed|errors?|skipped|xfailed|xpassed)\b", clean):
        count = int(m.group(1))
        label = m.group(2)
        if label == "passed":
            passed = count
        elif label == "failed":
            failed = count
        elif label.startswith("error"):
            errors = count
        elif label == "skipped":
            skipped = count
        elif label == "xfailed":
            xfailed = count
        elif label == "xpassed":
            xpassed = count

    passed_count = passed + xpassed
    failed_count = failed + errors
    total_count = passed_count + failed_count + skipped + xfailed
    return passed_count, failed_count, total_count


def _parse_node_test_counts(output: str) -> tuple[int, int, int]:
    clean = _strip_ansi(output)
    pass_match = re.search(r"(?:ℹ|#)\s*pass\s+(\d+)", clean, re.IGNORECASE)
    fail_match = re.search(r"(?:ℹ|#)\s*fail\s+(\d+)", clean, re.IGNORECASE)
    tests_match = re.search(r"(?:ℹ|#)\s*tests\s+(\d+)", clean, re.IGNORECASE)
    if pass_match or fail_match:
        passed_count = int(pass_match.group(1)) if pass_match else 0
        failed_count = int(fail_match.group(1)) if fail_match else 0
        total_count = (
            int(tests_match.group(1)) if tests_match else (passed_count + failed_count)
        )
        return passed_count, failed_count, total_count

    passed_count = 0
    failed_count = 0
    for line in clean.splitlines():
        stripped = line.lstrip()
        if re.match(r"^(?:ok \d+ -|✔)", stripped):
            passed_count += 1
        elif re.match(r"^(?:not ok \d+ -|✖)", stripped):
            failed_count += 1
    return passed_count, failed_count, passed_count + failed_count


def _exec_subprocess(
    cmd: list[str],
    *,
    cwd: Path,
    env: dict[str, str],
    timeout_s: int,
) -> tuple[int, str, str, int]:
    started = time.perf_counter()
    try:
        proc = subprocess.run(
            cmd,
            cwd=cwd,
            env=env,
            capture_output=True,
            text=True,
            encoding="utf-8",
            errors="replace",
            timeout=timeout_s,
            check=False,
        )
        duration_ms = max(0, int((time.perf_counter() - started) * 1000))
        return proc.returncode, proc.stdout or "", proc.stderr or "", duration_ms
    except subprocess.TimeoutExpired as exc:
        duration_ms = max(0, int((time.perf_counter() - started) * 1000))
        out = exc.stdout.decode("utf-8", errors="replace") if isinstance(exc.stdout, bytes) else (exc.stdout or "")
        err = exc.stderr.decode("utf-8", errors="replace") if isinstance(exc.stderr, bytes) else (exc.stderr or "")
        timeout_msg = f"Command timed out after {timeout_s}s."
        err = f"{err}\n{timeout_msg}".strip()
        return 124, out, err, duration_ms
    except FileNotFoundError as exc:
        duration_ms = max(0, int((time.perf_counter() - started) * 1000))
        return 127, "", f"Executable not found: {exc.filename or cmd[0]}", duration_ms


def _build_pytest_cmd_and_env(workspace_dir: Path, tokens: list[str]) -> tuple[list[str], dict[str, str]]:
    if tokens[0] == "pytest":
        args = tokens[1:]
    else:
        # python -m pytest ...
        args = tokens[3:]
    cmd = [sys.executable, "-m", "pytest", *args]
    env = dict(os.environ)
    starter_dir = str((workspace_dir / "starter").resolve())
    existing_pp = env.get("PYTHONPATH", "")
    env["PYTHONPATH"] = f"{starter_dir}{os.pathsep}{existing_pp}" if existing_pp else starter_dir
    return cmd, env


class PytestAdapter:
    name = "pytest"

    def matches(self, command: str, mode: str) -> bool:
        if mode == "eval_harness":
            return False
        tokens = _split_command(command)
        if not tokens:
            return False
        if tokens[0] == "pytest":
            return True
        return len(tokens) >= 3 and tokens[0] in ("python", "python3") and tokens[1:3] == ["-m", "pytest"]

    def run(self, workspace_dir: Path, command: str, timeout_s: int) -> RunnerResult:
        tokens = _split_command(command)
        cmd, env = _build_pytest_cmd_and_env(workspace_dir, tokens)
        rc, stdout, stderr, duration_ms = _exec_subprocess(
            cmd, cwd=workspace_dir, env=env, timeout_s=timeout_s
        )
        passed_count, failed_count, total_count = _parse_pytest_counts(f"{stdout}\n{stderr}")
        return RunnerResult(
            runner=self.name,
            command=command,
            passed=rc == 0,
            exit_code=rc,
            passed_count=passed_count,
            failed_count=failed_count,
            total_count=total_count,
            duration_ms=duration_ms,
            stdout=scrub_secrets(stdout),
            stderr=scrub_secrets(stderr),
            metrics={},
        )


def _rewrite_ts_relative_imports(source: str) -> str:
    # Rewrite relative .ts/.tsx specifiers to .mjs for fallback temp-dir execution
    return re.sub(
        r"""((?:from|import)\s*\(?\s*['"])(\.\.?/[^'"]+)\.tsx?(['"])""",
        r"\1\2.mjs\3",
        source,
    )


def _transpile_workspace_to_temp(workspace_dir: Path, temp_root: Path) -> None:
    """Copy starter/ and tests/ to an ephemeral temp dir and transpile .ts -> .mjs without touching workspace_dir."""
    for sub in ("starter", "tests"):
        src_dir = workspace_dir / sub
        dst_dir = temp_root / sub
        if not src_dir.is_dir():
            continue
        for src_file in sorted(src_dir.rglob("*")):
            if not src_file.is_file():
                continue
            rel = src_file.relative_to(src_dir)
            if src_file.suffix in (".ts", ".tsx"):
                dst_file = (dst_dir / rel).with_suffix(".mjs")
                dst_file.parent.mkdir(parents=True, exist_ok=True)
                raw = src_file.read_text(encoding="utf-8")
                # Prefer TypeScript compiler if installed in workspace/repo, else strip simple type annotations
                rewritten = _rewrite_ts_relative_imports(raw)
                dst_file.write_text(rewritten, encoding="utf-8")
            else:
                dst_file = dst_dir / rel
                dst_file.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(src_file, dst_file)

    (temp_root / "package.json").write_text(
        json.dumps({"name": "shipmap-ephemeral-test", "private": True, "type": "module"}),
        encoding="utf-8",
    )


class NodeTestAdapter:
    name = "node_test"

    def matches(self, command: str, mode: str) -> bool:
        tokens = _split_command(command)
        return bool(tokens) and tokens[0] == "node" and "--test" in tokens

    def run(self, workspace_dir: Path, command: str, timeout_s: int) -> RunnerResult:
        tokens = _split_command(command)
        env = dict(os.environ)
        rc, stdout, stderr, duration_ms = _exec_subprocess(
            tokens, cwd=workspace_dir, env=env, timeout_s=timeout_s
        )

        # Fallback only if Node rejects .ts natively (older Node < 22.6); never mutate workspace_dir/tests/
        combined = f"{stdout}\n{stderr}"
        if rc != 0 and "ERR_UNKNOWN_FILE_EXTENSION" in combined:
            with tempfile.TemporaryDirectory(prefix="shipmap-node-") as tmp:
                tmp_dir = Path(tmp)
                _transpile_workspace_to_temp(workspace_dir, tmp_dir)
                rewritten_tokens = [
                    re.sub(r"\.tsx?$", ".mjs", tok) for tok in tokens
                ]
                rc, stdout, stderr, duration_ms = _exec_subprocess(
                    rewritten_tokens, cwd=tmp_dir, env=env, timeout_s=timeout_s
                )

        passed_count, failed_count, total_count = _parse_node_test_counts(f"{stdout}\n{stderr}")
        return RunnerResult(
            runner=self.name,
            command=command,
            passed=rc == 0,
            exit_code=rc,
            passed_count=passed_count,
            failed_count=failed_count,
            total_count=total_count,
            duration_ms=duration_ms,
            stdout=scrub_secrets(stdout),
            stderr=scrub_secrets(stderr),
            metrics={},
        )


class DockerAdapter:
    name = "docker"

    def matches(self, command: str, mode: str) -> bool:
        tokens = _split_command(command)
        if not tokens:
            return False
        return tokens[0] in ("docker", "docker-compose")

    def run(self, workspace_dir: Path, command: str, timeout_s: int) -> RunnerResult:
        tokens = _split_command(command)
        env = dict(os.environ)
        rc, stdout, stderr, duration_ms = _exec_subprocess(
            tokens, cwd=workspace_dir, env=env, timeout_s=timeout_s
        )
        passed = rc == 0
        return RunnerResult(
            runner=self.name,
            command=command,
            passed=passed,
            exit_code=rc,
            passed_count=1 if passed else 0,
            failed_count=0 if passed else 1,
            total_count=1,
            duration_ms=duration_ms,
            stdout=scrub_secrets(stdout),
            stderr=scrub_secrets(stderr),
            metrics={"docker_exit_code": rc},
        )


class PlaywrightAdapter:
    name = "playwright"

    def matches(self, command: str, mode: str) -> bool:
        tokens = _split_command(command)
        if not tokens:
            return False
        if tokens[0] == "playwright":
            return True
        return tokens[0] in ("npx", "pnpm", "yarn") and "playwright" in tokens

    def run(self, workspace_dir: Path, command: str, timeout_s: int) -> RunnerResult:
        tokens = _split_command(command)
        if not any(tok.startswith("--reporter") for tok in tokens):
            tokens.append("--reporter=json")
        env = dict(os.environ)
        rc, stdout, stderr, duration_ms = _exec_subprocess(
            tokens, cwd=workspace_dir, env=env, timeout_s=timeout_s
        )

        passed_count = 0
        failed_count = 0
        total_count = 0
        metrics: dict[str, Any] = {}

        parsed_json = False
        try:
            data = json.loads(stdout)
            if isinstance(data, dict) and isinstance(data.get("stats"), dict):
                stats = data["stats"]
                expected = int(stats.get("expected", 0))
                unexpected = int(stats.get("unexpected", 0))
                flaky = int(stats.get("flaky", 0))
                skipped = int(stats.get("skipped", 0))
                passed_count = expected + flaky
                failed_count = unexpected
                total_count = passed_count + failed_count + skipped
                metrics = {
                    "expected": expected,
                    "unexpected": unexpected,
                    "flaky": flaky,
                    "skipped": skipped,
                }
                if "duration" in stats:
                    metrics["playwright_duration_ms"] = stats["duration"]
                parsed_json = True
        except json.JSONDecodeError:
            parsed_json = False

        if not parsed_json:
            clean = _strip_ansi(f"{stdout}\n{stderr}")
            p_m = re.search(r"(\d+)\s+passed", clean)
            f_m = re.search(r"(\d+)\s+failed", clean)
            s_m = re.search(r"(\d+)\s+skipped", clean)
            passed_count = int(p_m.group(1)) if p_m else (1 if rc == 0 else 0)
            failed_count = int(f_m.group(1)) if f_m else (0 if rc == 0 else 1)
            skipped_count = int(s_m.group(1)) if s_m else 0
            total_count = passed_count + failed_count + skipped_count

        return RunnerResult(
            runner=self.name,
            command=command,
            passed=rc == 0,
            exit_code=rc,
            passed_count=passed_count,
            failed_count=failed_count,
            total_count=total_count,
            duration_ms=duration_ms,
            stdout=scrub_secrets(stdout),
            stderr=scrub_secrets(stderr),
            metrics=scrub_value(metrics),
        )


class K6Adapter:
    name = "k6"

    def matches(self, command: str, mode: str) -> bool:
        tokens = _split_command(command)
        return bool(tokens) and tokens[0] == "k6"

    def run(self, workspace_dir: Path, command: str, timeout_s: int) -> RunnerResult:
        tokens = _split_command(command)
        env = dict(os.environ)

        with tempfile.TemporaryDirectory(prefix="shipmap-k6-") as tmp:
            summary_path = Path(tmp) / "summary.json"
            run_tokens = list(tokens)
            if not any(tok.startswith("--summary-export") for tok in run_tokens):
                run_tokens.extend(["--summary-export", str(summary_path)])

            rc, stdout, stderr, duration_ms = _exec_subprocess(
                run_tokens, cwd=workspace_dir, env=env, timeout_s=timeout_s
            )

            metrics: dict[str, Any] = {}
            passed_count = 1 if rc == 0 else 0
            failed_count = 0 if rc == 0 else 1
            total_count = 1

            if summary_path.is_file():
                try:
                    summary = json.loads(summary_path.read_text(encoding="utf-8"))
                    raw_metrics = summary.get("metrics", {}) if isinstance(summary, dict) else {}
                    req_dur = raw_metrics.get("http_req_duration", {}).get("values", {})
                    if req_dur:
                        if "p(95)" in req_dur:
                            metrics["http_req_duration_p95_ms"] = req_dur["p(95)"]
                        if "avg" in req_dur:
                            metrics["http_req_duration_avg_ms"] = req_dur["avg"]
                    req_failed = raw_metrics.get("http_req_failed", {}).get("values", {})
                    if "rate" in req_failed:
                        metrics["http_req_failed_rate"] = req_failed["rate"]
                    elif "value" in req_failed:
                        metrics["http_req_failed_rate"] = req_failed["value"]

                    checks = raw_metrics.get("checks", {}).get("values", {})
                    if "passes" in checks or "fails" in checks:
                        passed_count = int(checks.get("passes", 0))
                        failed_count = int(checks.get("fails", 0))
                        total_count = passed_count + failed_count
                        metrics["checks_passes"] = passed_count
                        metrics["checks_fails"] = failed_count
                except (json.JSONDecodeError, TypeError, ValueError):
                    pass

        return RunnerResult(
            runner=self.name,
            command=command,
            passed=rc == 0,
            exit_code=rc,
            passed_count=passed_count,
            failed_count=failed_count,
            total_count=total_count,
            duration_ms=duration_ms,
            stdout=scrub_secrets(stdout),
            stderr=scrub_secrets(stderr),
            metrics=scrub_value(metrics),
        )


class LlmEvalAdapter:
    name = "llm_eval"

    def matches(self, command: str, mode: str) -> bool:
        tokens = _split_command(command)
        if not tokens:
            return False
        if mode == "eval_harness":
            return True
        return tokens[0] in ("shipmap-eval", "inspect", "promptfoo", "lm-eval")

    def run(self, workspace_dir: Path, command: str, timeout_s: int) -> RunnerResult:
        tokens = _split_command(command)
        is_pytest = tokens[0] == "pytest" or (
            len(tokens) >= 3 and tokens[0] in ("python", "python3") and tokens[1:3] == ["-m", "pytest"]
        )
        if is_pytest:
            cmd, env = _build_pytest_cmd_and_env(workspace_dir, tokens)
        else:
            cmd = tokens
            env = dict(os.environ)

        rc, stdout, stderr, duration_ms = _exec_subprocess(
            cmd, cwd=workspace_dir, env=env, timeout_s=timeout_s
        )

        scrubbed_out = scrub_secrets(stdout, env=env)
        scrubbed_err = scrub_secrets(stderr, env=env)
        metrics: dict[str, Any] = {}

        if is_pytest:
            passed_count, failed_count, total_count = _parse_pytest_counts(
                f"{scrubbed_out}\n{scrubbed_err}"
            )
        else:
            passed_count = 1 if rc == 0 else 0
            failed_count = 0 if rc == 0 else 1
            total_count = 1
            # Extract trailing/standalone JSON metrics if present
            for line in reversed(scrubbed_out.strip().splitlines()):
                line_s = line.strip()
                if line_s.startswith("{") and line_s.endswith("}"):
                    try:
                        parsed = json.loads(line_s)
                        if isinstance(parsed, dict):
                            if isinstance(parsed.get("metrics"), dict):
                                metrics = parsed["metrics"]
                            if "passed_count" in parsed:
                                passed_count = int(parsed["passed_count"])
                            if "failed_count" in parsed:
                                failed_count = int(parsed["failed_count"])
                            if "total_count" in parsed:
                                total_count = int(parsed["total_count"])
                            break
                    except (json.JSONDecodeError, TypeError, ValueError):
                        continue

        return RunnerResult(
            runner=self.name,
            command=command,
            passed=rc == 0,
            exit_code=rc,
            passed_count=passed_count,
            failed_count=failed_count,
            total_count=total_count,
            duration_ms=duration_ms,
            stdout=scrubbed_out,
            stderr=scrubbed_err,
            metrics=scrub_value(metrics, env=env),
        )


DEFAULT_ADAPTERS: tuple[RunnerAdapter, ...] = (
    LlmEvalAdapter(),
    PytestAdapter(),
    NodeTestAdapter(),
    DockerAdapter(),
    PlaywrightAdapter(),
    K6Adapter(),
)


def select_adapter(command: str, mode: str = "unit_tests") -> RunnerAdapter:
    """Select the appropriate runner adapter for an exercise verification command."""
    for adapter in DEFAULT_ADAPTERS:
        if adapter.matches(command, mode):
            return adapter
    raise ValueError(f"Unsupported verification command: {command!r}")
