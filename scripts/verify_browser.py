#!/usr/bin/env python3
"""Playwright browser & HTTP verification suite for ShipMap Phase 1, Phase 2 & Phase 3."""

from __future__ import annotations

import argparse
import json
import os
import shutil
import signal
import socket
import sqlite3
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from dataclasses import dataclass
from pathlib import Path
from typing import IO, Iterable

import yaml
from playwright.sync_api import Browser, BrowserContext, Page, sync_playwright

REPO_ROOT = Path(__file__).resolve().parent.parent
CONTENT_DIR = REPO_ROOT / "content"

PROXY_ENV_KEYS: tuple[str, ...] = (
    "http_proxy",
    "https_proxy",
    "HTTP_PROXY",
    "HTTPS_PROXY",
    "all_proxy",
    "ALL_PROXY",
)

NO_PROXY_OPENER = urllib.request.build_opener(urllib.request.ProxyHandler({}))
_SERVER_LOGS: dict[int, tuple[IO[str], Path]] = {}

VIEWPORTS: tuple[tuple[int, int], ...] = (
    (375, 812),
    (768, 1024),
    (1024, 768),
    (1440, 900),
)

THEMES: tuple[str, ...] = ("light", "dark")

AUDIT_ROUTES: tuple[str, ...] = (
    "/",
    "/tracks/00-foundation/cli-http-task-runner",
    "/tracks/01-core-sde/rate-limiter-circuit-breaker",
    "/docs",
    "/docs/projects/grounded-hybrid-rag",
    "/review",
    "/studio",
    "/studio/cli-http-task-runner/01-atomic-task-store",
    "/studio/sql-expense-ledger/01-normalized-ledger-schema",
    "/admin",
)


def get_expected_quiz_card_count() -> int:
    total = 0
    for path in sorted((CONTENT_DIR / "concepts").glob("*.yaml")):
        data = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
        total += len(data.get("quiz", []))
    return total

COOP_COEP_ISOLATED_ROUTES: tuple[str, ...] = (
    "/studio",
    "/studio/probe",
    "/studio/cli-http-task-runner/01-atomic-task-store",
)

COOP_COEP_UNISOLATED_ROUTES: tuple[str, ...] = (
    "/",
    "/docs",
)

NOJS_VIEWPORTS: tuple[tuple[int, int], ...] = (
    (375, 812),
    (1440, 900),
)

NOJS_ROUTES: tuple[str, ...] = (
    "/docs",
    "/docs/projects/grounded-hybrid-rag",
    "/docs/concepts/atomic-file-writes",
)


@dataclass
class CheckFailure:
    section: str
    url: str
    viewport: str
    theme: str
    detail: str

    def format(self) -> str:
        return (
            f"[{self.section}] url={self.url} viewport={self.viewport} "
            f"theme={self.theme}: {self.detail}"
        )


def find_free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
        return int(sock.getsockname()[1])


def ensure_local_sqlite_db() -> Path:
    db_path = REPO_ROOT / "dist" / "shipmap_local.db"
    schema_path = REPO_ROOT / "infra" / "d1" / "migrations" / "0001_shipmap_schema.sql"
    principles_schema_path = REPO_ROOT / "infra" / "d1" / "migrations" / "0002_principles.sql"
    principles_seed_path = REPO_ROOT / "infra" / "d1" / "seeds" / "0002_principles_seed.sql"
    fp_schema_path = REPO_ROOT / "infra" / "d1" / "migrations" / "0003_first_principles_stage.sql"
    fp_seed_path = REPO_ROOT / "infra" / "d1" / "seeds" / "0003_four_stage_curriculum_seed.sql"
    seed_sql_path = REPO_ROOT / "dist" / "shipmap_seed.sql"

    needs_seed = not db_path.exists()
    if not needs_seed:
        try:
            with sqlite3.connect(db_path) as conn:
                count = conn.execute("SELECT COUNT(*) FROM projects").fetchone()[0]
                p_count = conn.execute("SELECT COUNT(*) FROM principles").fetchone()[0]
                if int(count) < 42 or int(p_count) < 20:
                    needs_seed = True
        except sqlite3.Error:
            needs_seed = True

    if needs_seed:
        db_path.parent.mkdir(parents=True, exist_ok=True)
        if not seed_sql_path.exists():
            subprocess.run(
                [sys.executable, str(REPO_ROOT / "scripts" / "sync_d1_content.py"), "--generate-sql", str(seed_sql_path)],
                cwd=str(REPO_ROOT),
                check=True,
            )
        if db_path.exists():
            db_path.unlink()
        with sqlite3.connect(db_path) as conn:
            conn.executescript(schema_path.read_text(encoding="utf-8"))
            conn.executescript(principles_schema_path.read_text(encoding="utf-8"))
            conn.executescript(seed_sql_path.read_text(encoding="utf-8"))
            conn.executescript(principles_seed_path.read_text(encoding="utf-8"))
            conn.executescript(fp_schema_path.read_text(encoding="utf-8"))
            conn.executescript(fp_seed_path.read_text(encoding="utf-8"))
    return db_path


def build_clean_env() -> dict[str, str]:
    env = os.environ.copy()
    for key in PROXY_ENV_KEYS:
        env.pop(key, None)
    has_d1_rest = bool(
        (env.get("CLOUDFLARE_ACCOUNT_ID") or env.get("CLOUDFLARE_D1_ACCOUNT_ID"))
        and env.get("CLOUDFLARE_D1_DATABASE_ID")
        and (env.get("CLOUDFLARE_API_TOKEN") or env.get("CLOUDFLARE_D1_API_TOKEN"))
    )
    if not has_d1_rest and not env.get("SHIPMAP_SQLITE_PATH"):
        env["SHIPMAP_SQLITE_PATH"] = str(ensure_local_sqlite_db())
    return env


def resolve_npm_executable() -> str:
    if os.name == "nt":
        found = shutil.which("npm.cmd") or shutil.which("npm")
    else:
        found = shutil.which("npm")
    if not found:
        raise RuntimeError("Could not locate 'npm' executable on PATH.")
    return found


def _read_log_tail(log_path: Path, max_chars: int = 8000) -> str:
    try:
        content = log_path.read_text(encoding="utf-8", errors="replace")
    except OSError:
        return ""
    if len(content) > max_chars:
        return content[-max_chars:]
    return content


def start_web_server(port: int, timeout_s: float = 45.0) -> subprocess.Popen[str]:
    web_dir = REPO_ROOT / "apps/web"
    next_bin = web_dir / "node_modules" / "next" / "dist" / "bin" / "next"
    node_exe = shutil.which("node")

    if node_exe and next_bin.is_file():
        cmd = [
            node_exe,
            str(next_bin),
            "start",
            "--port",
            str(port),
            "--hostname",
            "127.0.0.1",
        ]
    else:
        npm_exe = resolve_npm_executable()
        cmd = [
            npm_exe,
            "run",
            "start",
            "--",
            "--port",
            str(port),
            "--hostname",
            "127.0.0.1",
        ]

    fd, log_path_str = tempfile.mkstemp(prefix="shipmap-web-", suffix=".log")
    os.close(fd)
    log_path = Path(log_path_str)
    log_file = log_path.open("w+", encoding="utf-8", errors="replace")

    kwargs: dict[str, object] = {
        "cwd": str(web_dir),
        "env": build_clean_env(),
        "stdin": subprocess.DEVNULL,
        "stdout": log_file,
        "stderr": subprocess.STDOUT,
        "text": True,
        "encoding": "utf-8",
        "errors": "replace",
    }
    if os.name == "nt":
        kwargs["creationflags"] = subprocess.CREATE_NEW_PROCESS_GROUP
    else:
        kwargs["start_new_session"] = True

    try:
        proc = subprocess.Popen(cmd, **kwargs)  # type: ignore[arg-type]
    except Exception:
        log_file.close()
        log_path.unlink(missing_ok=True)
        raise

    _SERVER_LOGS[id(proc)] = (log_file, log_path)
    base_url = f"http://127.0.0.1:{port}"
    deadline = time.monotonic() + timeout_s
    last_err = ""

    try:
        while time.monotonic() < deadline:
            exit_code = proc.poll()
            if exit_code is not None:
                log_file.flush()
                output = _read_log_tail(log_path)
                raise RuntimeError(
                    f"Next.js server exited prematurely with code {exit_code}.\nOutput:\n{output}"
                )
            try:
                with NO_PROXY_OPENER.open(f"{base_url}/", timeout=2.0) as resp:
                    if resp.status == 200:
                        return proc
            except (urllib.error.URLError, TimeoutError, OSError) as exc:
                last_err = str(exc)
            time.sleep(0.35)

        log_file.flush()
        output = _read_log_tail(log_path)
        raise RuntimeError(
            f"Timed out waiting {timeout_s:.0f}s for Next.js server at {base_url}: {last_err}\nOutput:\n{output}"
        )
    except BaseException:
        stop_web_server(proc)
        raise


def stop_web_server(proc: subprocess.Popen[str] | None) -> None:
    if proc is None:
        return
    log_entry = _SERVER_LOGS.pop(id(proc), None)

    try:
        if proc.poll() is None:
            try:
                if os.name == "nt":
                    try:
                        subprocess.run(
                            ["taskkill", "/F", "/T", "/PID", str(proc.pid)],
                            stdin=subprocess.DEVNULL,
                            capture_output=True,
                            text=True,
                            check=False,
                            timeout=5,
                        )
                    except subprocess.TimeoutExpired:
                        proc.kill()
                else:
                    pgid = os.getpgid(proc.pid)
                    os.killpg(pgid, signal.SIGTERM)
                    try:
                        proc.wait(timeout=5)
                    except subprocess.TimeoutExpired:
                        os.killpg(pgid, signal.SIGKILL)
            except (ProcessLookupError, OSError):
                pass
            finally:
                try:
                    proc.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    proc.kill()
                    try:
                        proc.wait(timeout=5)
                    except subprocess.TimeoutExpired:
                        pass
    finally:
        if log_entry is not None:
            log_file, log_path = log_entry
            try:
                log_file.close()
            except OSError:
                pass
            try:
                log_path.unlink(missing_ok=True)
            except OSError:
                pass


def http_get_headers(url: str) -> tuple[int, dict[str, str]]:
    req = urllib.request.Request(url, method="GET")
    with NO_PROXY_OPENER.open(req, timeout=10.0) as resp:
        headers = {k.lower(): v for k, v in resp.headers.items()}
        return int(resp.status), headers


def verify_coop_coep_headers(base_url: str, failures: list[CheckFailure]) -> int:
    checked = 0
    for route in COOP_COEP_ISOLATED_ROUTES:
        checked += 1
        try:
            status, headers = http_get_headers(f"{base_url}{route}")
            if status != 200:
                failures.append(
                    CheckFailure("COOP/COEP", route, "http", "n/a", f"Expected 200, got {status}")
                )
            coop = headers.get("cross-origin-opener-policy", "")
            coep = headers.get("cross-origin-embedder-policy", "")
            if coop != "same-origin":
                failures.append(
                    CheckFailure(
                        "COOP/COEP",
                        route,
                        "http",
                        "n/a",
                        f"Expected Cross-Origin-Opener-Policy='same-origin', got {coop!r}",
                    )
                )
            if coep != "require-corp":
                failures.append(
                    CheckFailure(
                        "COOP/COEP",
                        route,
                        "http",
                        "n/a",
                        f"Expected Cross-Origin-Embedder-Policy='require-corp', got {coep!r}",
                    )
                )
        except Exception as exc:  # noqa: BLE001
            failures.append(CheckFailure("COOP/COEP", route, "http", "n/a", str(exc)))

    for route in COOP_COEP_UNISOLATED_ROUTES:
        checked += 1
        try:
            status, headers = http_get_headers(f"{base_url}{route}")
            if status != 200:
                failures.append(
                    CheckFailure("COOP/COEP", route, "http", "n/a", f"Expected 200, got {status}")
                )
            coep = headers.get("cross-origin-embedder-policy", "")
            if coep.lower() == "require-corp":
                failures.append(
                    CheckFailure(
                        "COOP/COEP",
                        route,
                        "http",
                        "n/a",
                        f"Route {route} must NOT return Cross-Origin-Embedder-Policy: require-corp",
                    )
                )
        except Exception as exc:  # noqa: BLE001
            failures.append(CheckFailure("COOP/COEP", route, "http", "n/a", str(exc)))
    return checked


def attach_error_listeners(
    page: Page,
    console_errors: list[str],
    page_errors: list[str],
    bad_responses: list[str],
) -> None:
    def on_console(msg) -> None:
        if msg.type == "error":
            console_errors.append(msg.text)

    def on_pageerror(err) -> None:
        page_errors.append(str(err))

    def on_response(resp) -> None:
        if resp.status >= 400:
            bad_responses.append(f"{resp.status} {resp.url}")

    page.on("console", on_console)
    page.on("pageerror", on_pageerror)
    page.on("response", on_response)


DOM_CLIPPING_AND_OVERFLOW_JS = """
() => {
  const vw = window.innerWidth;
  const scrollWidth = document.documentElement.scrollWidth;
  const overflow = scrollWidth > vw + 1;
  const clipped = [];

  const isVisible = (el) => {
    const style = window.getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") {
      return false;
    }
    const rect = el.getBoundingClientRect();
    return rect.width > 0.5 && rect.height > 0.5;
  };

  const candidates = document.querySelectorAll(
    "button, a, nav a, h1, h2, [role='tab'], span[class*='rounded-[4px]'], .docs-serif-label"
  );

  for (const el of candidates) {
    if (!isVisible(el)) continue;
    // React Flow canvas nodes live inside an intentionally pan/zoomed overflow-hidden viewport
    if (el.closest(".react-flow__renderer")) continue;
    // Skip hidden mobile/desktop nav wrappers
    if (el.closest("details.docs-mobile-nav:not([open])") && el.tagName.toLowerCase() !== "summary") {
      continue;
    }

    const rect = el.getBoundingClientRect();
    const inHorizontalScroll = Boolean(el.closest(".overflow-x-auto"));

    if (!inHorizontalScroll && (rect.left < -1 || rect.right > vw + 1)) {
      clipped.push(
        `out-of-viewport(${el.tagName.toLowerCase()}): '${(el.innerText || el.getAttribute("aria-label") || "").trim().slice(0, 48)}' rect=[${Math.round(rect.left)},${Math.round(rect.right)}] vw=${vw}`
      );
      continue;
    }

    const tag = el.tagName.toLowerCase();
    const isInteractiveOrChip =
      tag === "button" ||
      tag === "a" ||
      el.getAttribute("role") === "tab" ||
      el.classList.contains("docs-serif-label") ||
      (tag === "span" && (el.className || "").includes("rounded-[4px]"));

    if (isInteractiveOrChip) {
      if (el.scrollWidth > el.clientWidth + 2) {
        clipped.push(
          `clipped-width(${tag}): '${(el.innerText || el.getAttribute("aria-label") || "").trim().slice(0, 48)}' scrollW=${el.scrollWidth} clientW=${el.clientWidth}`
        );
      }
    }
  }

  // Explicitly audit +n disclosure controls
  const plusButtons = document.querySelectorAll("button[aria-label^='Show '][aria-label$='more concepts']");
  for (const btn of plusButtons) {
    if (!isVisible(btn)) continue;
    const rect = btn.getBoundingClientRect();
    if (rect.left < -1 || rect.right > vw + 1 || btn.scrollWidth > btn.clientWidth + 2) {
      clipped.push(
        `clipped-+n-control: '${btn.innerText.trim()}' rect=[${Math.round(rect.left)},${Math.round(rect.right)}] scrollW=${btn.scrollWidth} clientW=${btn.clientWidth}`
      );
    }
  }

  return {
    vw,
    scrollWidth,
    overflow,
    clipped,
  };
}
"""


def audit_responsive_routes(browser: Browser, base_url: str, failures: list[CheckFailure]) -> int:
    checks_run = 0
    for theme in THEMES:
        for width, height in VIEWPORTS:
            vp_label = f"{width}x{height}"
            context = browser.new_context(
                viewport={"width": width, "height": height},
                color_scheme=theme,
            )
            context.add_init_script(f"window.localStorage.setItem('shipmap-theme', '{theme}');")
            try:
                for route in AUDIT_ROUTES:
                    checks_run += 1
                    page = context.new_page()
                    console_errors: list[str] = []
                    page_errors: list[str] = []
                    bad_responses: list[str] = []
                    attach_error_listeners(page, console_errors, page_errors, bad_responses)

                    try:
                        resp = page.goto(f"{base_url}{route}", wait_until="load", timeout=20000)
                        if resp is None or resp.status >= 400:
                            failures.append(
                                CheckFailure(
                                    "Navigation",
                                    route,
                                    vp_label,
                                    theme,
                                    f"HTTP status {resp.status if resp else 'None'}",
                                )
                            )
                            continue

                        if route == "/":
                            page.locator(".react-flow__node").first.wait_for(state="visible", timeout=10000)
                        else:
                            page.locator("h1").first.wait_for(state="visible", timeout=10000)

                        # Allow layout & React Flow fitView timer to settle
                        page.wait_for_timeout(250)

                        applied_theme = page.evaluate(
                            "() => document.documentElement.getAttribute('data-theme')"
                        )
                        if applied_theme != theme:
                            failures.append(
                                CheckFailure(
                                    "Theme",
                                    route,
                                    vp_label,
                                    theme,
                                    f"Expected data-theme={theme!r}, got {applied_theme!r}",
                                )
                            )

                        if route.startswith("/studio"):
                            isolated = page.evaluate("() => window.crossOriginIsolated === true")
                            if not isolated:
                                failures.append(
                                    CheckFailure(
                                        "CrossOriginIsolated",
                                        route,
                                        vp_label,
                                        theme,
                                        "Expected window.crossOriginIsolated === true on Studio route",
                                    )
                                )

                        if console_errors:
                            failures.append(
                                CheckFailure(
                                    "ConsoleError",
                                    route,
                                    vp_label,
                                    theme,
                                    "; ".join(console_errors),
                                )
                            )
                        if page_errors:
                            failures.append(
                                CheckFailure(
                                    "PageError",
                                    route,
                                    vp_label,
                                    theme,
                                    "; ".join(page_errors),
                                )
                            )
                        if bad_responses:
                            failures.append(
                                CheckFailure(
                                    "HTTP>=400",
                                    route,
                                    vp_label,
                                    theme,
                                    "; ".join(bad_responses),
                                )
                            )

                        layout_info = page.evaluate(DOM_CLIPPING_AND_OVERFLOW_JS)
                        if layout_info["overflow"]:
                            failures.append(
                                CheckFailure(
                                    "Overflow",
                                    route,
                                    vp_label,
                                    theme,
                                    f"scrollWidth={layout_info['scrollWidth']} > innerWidth={layout_info['vw']}",
                                )
                            )
                        for clip_msg in layout_info["clipped"]:
                            failures.append(
                                CheckFailure("ClippedControl", route, vp_label, theme, clip_msg)
                            )
                    finally:
                        page.close()
            finally:
                context.close()
    return checks_run


def audit_interactive_explorer(browser: Browser, base_url: str, failures: list[CheckFailure]) -> int:
    checks_run = 0
    for width, height in ((1440, 900), (375, 812)):
        vp_label = f"{width}x{height}"
        context = browser.new_context(
            viewport={"width": width, "height": height},
            color_scheme="dark",
        )
        context.add_init_script("window.localStorage.setItem('shipmap-theme', 'dark');")
        page = context.new_page()
        console_errors: list[str] = []
        page_errors: list[str] = []
        bad_responses: list[str] = []
        attach_error_listeners(page, console_errors, page_errors, bad_responses)

        try:
            page.goto(f"{base_url}/", wait_until="load", timeout=20000)
            page.locator(".react-flow__node").first.wait_for(state="visible", timeout=10000)
            page.wait_for_timeout(200)

            # 1. Track Selector switches tracks: 00-foundation, 05-genai-engineering, 01-core-sde
            checks_run += 1
            track_selector = page.locator("section[aria-label='Track selector']")
            t00_btn = track_selector.locator("button", has_text="Shared Engineering Foundation")
            t00_btn.click()
            if t00_btn.get_attribute("aria-pressed") != "true":
                failures.append(
                    CheckFailure("Explorer", "/", vp_label, "dark", "Track 00 button did not become aria-pressed=true")
                )
            preview = page.locator("section[aria-label='Live exercise preview']")
            preview.wait_for(state="visible", timeout=5000)
            if "Bytes, Streams, Exit Codes & Git Objects From Scratch" not in preview.inner_text():
                failures.append(
                    CheckFailure("Explorer", "/", vp_label, "dark", "Track 00 preview did not default to Stage 0 First Principles project")
                )

            t05_btn = track_selector.locator("button", has_text="Gen AI Engineering")
            t05_btn.click()
            if t05_btn.get_attribute("aria-pressed") != "true":
                failures.append(
                    CheckFailure("Explorer", "/", vp_label, "dark", "Track 05 button did not become aria-pressed=true")
                )
            if "Tokens, Cosine Embeddings & BM25 Math From Scratch" not in preview.inner_text():
                failures.append(
                    CheckFailure("Explorer", "/", vp_label, "dark", "Track 05 preview did not default to Tokens, Cosine Embeddings & BM25 Math From Scratch")
                )

            t01_btn = track_selector.locator("button", has_text="Core SDE / SWE")
            t01_btn.click()
            if t01_btn.get_attribute("aria-pressed") != "true":
                failures.append(
                    CheckFailure("Explorer", "/", vp_label, "dark", "Track 01 button did not become aria-pressed=true")
                )
            preview.wait_for(state="visible", timeout=5000)
            t01_preview_text = preview.inner_text()
            if "Dynamic Arrays, Hash Maps, Queues & Big-O Lab" not in t01_preview_text:
                failures.append(
                    CheckFailure("Explorer", "/", vp_label, "dark", "Track 01 preview did not default to Stage 0 First Principles project Dynamic Arrays, Hash Maps, Queues & Big-O Lab")
                )
            if "start here" not in t01_preview_text.lower():
                failures.append(
                    CheckFailure("Explorer", "/", vp_label, "dark", "Track 01 Stage 0 preview missing Start Here badge")
                )

            # Stage Filter switches across Beginner and Intermediate on Track 01 and resets cleanly
            stage_filter_section = page.locator("section[aria-label='Stage filter']")
            stage_filter_section.wait_for(state="visible", timeout=5000)
            beg_btn = stage_filter_section.locator("button", has_text="1. Beginner")
            beg_btn.click()
            if "In-Memory Key-Value Cache & TTL Store" not in preview.inner_text():
                failures.append(
                    CheckFailure("Explorer", "/", vp_label, "dark", "Stage filter '1. Beginner' did not switch Track 01 preview to In-Memory Key-Value Cache & TTL Store")
                )
            inter_btn = stage_filter_section.locator("button", has_text="2. Intermediate")
            inter_btn.click()
            if inter_btn.get_attribute("aria-pressed") != "true":
                failures.append(
                    CheckFailure("Explorer", "/", vp_label, "dark", "Stage filter '2. Intermediate' did not set aria-pressed=true")
                )
            if "Rate Limiter & Circuit Breaker Library" not in preview.inner_text():
                failures.append(
                    CheckFailure("Explorer", "/", vp_label, "dark", "Stage filter '2. Intermediate' did not switch Track 01 preview to Rate Limiter & Circuit Breaker Library")
                )
            stage_filter_section.locator("button", has_text="All Stages").click()

            # Return to Track 00 for Graph/Table + Project/Exercise selection checks
            t00_btn.click()
            preview.wait_for(state="visible", timeout=5000)

            # 2. Dual View Toggle: Graph View (.react-flow__node) <-> Curriculum Table (<table> with tabular-nums)
            checks_run += 1
            mode_group = page.locator("[role='group'][aria-label='Curriculum display mode']")
            graph_btn = mode_group.locator("button", has_text="Graph View")
            table_btn = mode_group.locator("button", has_text="Curriculum Table")

            if graph_btn.get_attribute("aria-pressed") != "true":
                failures.append(
                    CheckFailure("Explorer", "/", vp_label, "dark", "Graph View should be active initially")
                )
            if page.locator(".react-flow__node").count() < 2:
                failures.append(
                    CheckFailure("Explorer", "/", vp_label, "dark", "React Flow rendered fewer than 2 nodes on Track 00")
                )

            table_btn.click()
            if table_btn.get_attribute("aria-pressed") != "true":
                failures.append(
                    CheckFailure("Explorer", "/", vp_label, "dark", "Curriculum Table button did not toggle aria-pressed=true")
                )
            table_el = page.locator("section[aria-label='Curriculum table'] table")
            table_el.wait_for(state="visible", timeout=5000)
            if table_el.locator(".tabular-nums").count() == 0:
                failures.append(
                    CheckFailure("Explorer", "/", vp_label, "dark", "Curriculum Table missing tabular-nums cells")
                )

            # 3. Clicking a project and exercise updates Exercise Preview Panel
            checks_run += 1
            sql_row_btn = table_el.locator("button", has_text="SQL Expense Ledger with Schema Migrations")
            sql_row_btn.click()
            if "SQL Expense Ledger with Schema Migrations" not in preview.locator("h2").inner_text():
                failures.append(
                    CheckFailure("Explorer", "/", vp_label, "dark", "Clicking SQL Expense Ledger row did not update preview panel")
                )

            tabs = preview.locator("[role='tab']")
            if tabs.count() < 3:
                failures.append(
                    CheckFailure("Explorer", "/", vp_label, "dark", f"Expected >= 3 exercise tabs, found {tabs.count()}")
                )
            else:
                tabs.nth(1).click()
                if tabs.nth(1).get_attribute("aria-selected") != "true":
                    failures.append(
                        CheckFailure("Explorer", "/", vp_label, "dark", "Clicking 2nd exercise tab did not set aria-selected=true")
                    )
                ex_heading = preview.locator("h3").inner_text().strip()
                if not ex_heading.startswith("2."):
                    failures.append(
                        CheckFailure("Explorer", "/", vp_label, "dark", f"Expected exercise heading '2. ...', got {ex_heading!r}")
                    )

            # Switch back to All Tracks + Graph View and verify React Flow node count >= 10
            track_selector.locator("button", has_text="All Tracks (Overview)").click()
            graph_btn.click()
            page.locator(".react-flow__node").first.wait_for(state="visible", timeout=5000)
            if page.locator(".react-flow__node").count() < 10:
                failures.append(
                    CheckFailure(
                        "Explorer",
                        "/",
                        vp_label,
                        "dark",
                        f"Expected 10 track nodes in All Tracks Graph View, got {page.locator('.react-flow__node').count()}",
                    )
                )

            # 4. Ctrl+K opens Command Search and filters results
            checks_run += 1
            page.keyboard.press("Control+k")
            dialog = page.locator("[role='dialog']")
            dialog.wait_for(state="visible", timeout=5000)
            search_input = dialog.locator("input[type='search']")
            search_input.fill("Hybrid RAG")
            options = dialog.locator("[role='option']")
            if options.count() == 0:
                failures.append(
                    CheckFailure("CommandSearch", "/", vp_label, "dark", "Search for 'Hybrid RAG' returned 0 results")
                )
            elif "Grounded Hybrid RAG" not in options.first.inner_text():
                failures.append(
                    CheckFailure(
                        "CommandSearch",
                        "/",
                        vp_label,
                        "dark",
                        f"Expected top search result for 'Hybrid RAG' to mention Grounded Hybrid RAG, got {options.first.inner_text()!r}",
                    )
                )
            page.keyboard.press("Escape")
            dialog.wait_for(state="hidden", timeout=5000)

            if console_errors or page_errors or bad_responses:
                failures.append(
                    CheckFailure(
                        "ExplorerErrors",
                        "/",
                        vp_label,
                        "dark",
                        f"console={console_errors} page={page_errors} http={bad_responses}",
                    )
                )
        finally:
            page.close()
            context.close()

    return checks_run


def audit_daily_review(browser: Browser, base_url: str, failures: list[CheckFailure]) -> int:
    checks_run = 0
    vp_label = "1440x900"
    context = browser.new_context(
        viewport={"width": 1440, "height": 900},
        color_scheme="dark",
    )
    context.add_init_script("window.localStorage.setItem('shipmap-theme', 'dark');")
    page = context.new_page()
    console_errors: list[str] = []
    page_errors: list[str] = []
    bad_responses: list[str] = []
    attach_error_listeners(page, console_errors, page_errors, bad_responses)

    try:
        expected_total_cards = get_expected_quiz_card_count()
        expected_after_one = expected_total_cards - 1

        checks_run += 1
        resp = page.goto(f"{base_url}/review", wait_until="load", timeout=20000)
        if resp is None or resp.status >= 400:
            failures.append(
                CheckFailure(
                    "DailyReview",
                    "/review",
                    vp_label,
                    "dark",
                    f"HTTP status {resp.status if resp else 'None'}",
                )
            )
            return checks_run

        total_el = page.locator("[data-testid='review-total-count']")
        total_el.wait_for(state="visible", timeout=10000)
        if total_el.inner_text().strip() != str(expected_total_cards):
            failures.append(
                CheckFailure(
                    "DailyReview",
                    "/review",
                    vp_label,
                    "dark",
                    f"Expected {expected_total_cards} total review cards, got {total_el.inner_text().strip()!r}",
                )
            )

        mode_badge = page.locator("[data-testid='review-sync-mode-badge']").inner_text().strip()
        if mode_badge != "Guest Offline Mode":
            failures.append(
                CheckFailure(
                    "DailyReview",
                    "/review",
                    vp_label,
                    "dark",
                    f"Expected Guest Offline Mode badge, got {mode_badge!r}",
                )
            )

        # Verify concept filter scopes down to 3 cards and restores expected_total_cards
        checks_run += 1
        concept_select = page.locator("[data-testid='review-concept-filter']")
        option_values = concept_select.locator("option").evaluate_all(
            "opts => opts.map(o => o.value)"
        )
        first_concept = next((v for v in option_values if v != "all"), None)
        if not first_concept:
            failures.append(
                CheckFailure("DailyReview", "/review", vp_label, "dark", "No concept options found in filter")
            )
        else:
            concept_select.select_option(first_concept)
            if total_el.inner_text().strip() != "3":
                failures.append(
                    CheckFailure(
                        "DailyReview",
                        "/review",
                        vp_label,
                        "dark",
                        f"Expected 3 cards for single concept {first_concept!r}, got {total_el.inner_text().strip()!r}",
                    )
                )
            concept_select.select_option("all")
            if total_el.inner_text().strip() != str(expected_total_cards):
                failures.append(
                    CheckFailure(
                        "DailyReview",
                        "/review",
                        vp_label,
                        "dark",
                        f"Expected {expected_total_cards} cards after resetting filter, got {total_el.inner_text().strip()!r}",
                    )
                )

        # Space reveals answer panel, '3' rates Good and persists in IndexedDB across reload
        checks_run += 1
        answer_panel = page.locator("[data-testid='review-answer-panel']")
        if answer_panel.count() != 0:
            failures.append(
                CheckFailure("DailyReview", "/review", vp_label, "dark", "Answer panel should start hidden")
            )

        page.locator("[data-testid='review-question']").click()
        page.keyboard.press("Space")
        answer_panel.wait_for(state="visible", timeout=5000)
        answer_text = answer_panel.inner_text()
        for expected_heading in ("EXPECTED ANSWER", "EXPLANATION", "Common Misconception"):
            if expected_heading.lower() not in answer_text.lower():
                failures.append(
                    CheckFailure(
                        "DailyReview",
                        "/review",
                        vp_label,
                        "dark",
                        f"Revealed answer panel missing {expected_heading!r}",
                    )
                )

        page.keyboard.press("3")
        reviewed_el = page.locator("[data-testid='review-reviewed-count']")
        new_el = page.locator("[data-testid='review-new-count']")
        page.wait_for_function(
            "() => document.querySelector('[data-testid=\"review-reviewed-count\"]')?.textContent?.trim() === '1'",
            timeout=5000,
        )
        if new_el.inner_text().strip() != str(expected_after_one):
            failures.append(
                CheckFailure(
                    "DailyReview",
                    "/review",
                    vp_label,
                    "dark",
                    f"Expected new count '{expected_after_one}' after rating 1 card, got {new_el.inner_text().strip()!r}",
                )
            )

        page.wait_for_timeout(300)
        page.reload(wait_until="load", timeout=20000)
        total_el.wait_for(state="visible", timeout=10000)
        page.wait_for_function(
            "() => document.querySelector('[data-testid=\"review-reviewed-count\"]')?.textContent?.trim() === '1'",
            timeout=5000,
        )
        if reviewed_el.inner_text().strip() != "1" or new_el.inner_text().strip() != str(expected_after_one):
            failures.append(
                CheckFailure(
                    "DailyReviewPersistence",
                    "/review",
                    vp_label,
                    "dark",
                    f"Expected persisted reviewed=1/new={expected_after_one} after reload, got reviewed={reviewed_el.inner_text().strip()!r}, new={new_el.inner_text().strip()!r}",
                )
            )

        if console_errors or page_errors or bad_responses:
            failures.append(
                CheckFailure(
                    "DailyReviewErrors",
                    "/review",
                    vp_label,
                    "dark",
                    f"console={console_errors} page={page_errors} http={bad_responses}",
                )
            )
    finally:
        page.close()
        context.close()

    return checks_run


def audit_studio_discussion(browser: Browser, base_url: str, failures: list[CheckFailure]) -> int:
    checks_run = 0
    route = "/studio/cli-http-task-runner/01-atomic-task-store"
    vp_label = "1440x900"
    context = browser.new_context(
        viewport={"width": 1440, "height": 900},
        color_scheme="light",
    )
    context.add_init_script("window.localStorage.setItem('shipmap-theme', 'light');")
    page = context.new_page()
    console_errors: list[str] = []
    page_errors: list[str] = []
    bad_responses: list[str] = []
    attach_error_listeners(page, console_errors, page_errors, bad_responses)

    try:
        checks_run += 1
        resp = page.goto(f"{base_url}{route}", wait_until="load", timeout=20000)
        if resp is None or resp.status >= 400:
            failures.append(
                CheckFailure("Discussion", route, vp_label, "light", f"HTTP {resp.status if resp else 'None'}")
            )
            return checks_run

        discussion_tab = page.locator("#studio-left-tab-discussion")
        discussion_tab.wait_for(state="visible", timeout=10000)
        discussion_tab.click()
        if discussion_tab.get_attribute("aria-selected") != "true":
            failures.append(
                CheckFailure("Discussion", route, vp_label, "light", "Discussion tab did not set aria-selected='true'")
            )

        storage_badge = page.locator("[data-testid='discussion-storage-badge']").inner_text().strip()
        if storage_badge != "Offline Local":
            failures.append(
                CheckFailure("Discussion", route, vp_label, "light", f"Expected 'Offline Local' badge, got {storage_badge!r}")
            )

        # Showcase gate toggle starts collapsed
        checks_run += 1
        showcase_toggle = page.locator("[data-testid='discussion-showcase-toggle']")
        if showcase_toggle.get_attribute("aria-expanded") != "false":
            failures.append(
                CheckFailure("Discussion", route, vp_label, "light", "Showcase toggle should start aria-expanded='false'")
            )
        showcase_toggle.click()
        if showcase_toggle.get_attribute("aria-expanded") != "true":
            failures.append(
                CheckFailure("Discussion", route, vp_label, "light", "Showcase toggle did not expand")
            )
        page.locator("[data-testid='discussion-showcase-list']").wait_for(state="visible", timeout=5000)
        showcase_toggle.click()
        if showcase_toggle.get_attribute("aria-expanded") != "false":
            failures.append(
                CheckFailure("Discussion", route, vp_label, "light", "Showcase toggle did not collapse")
            )

        # Post Q&A thread + upvote + post Solution Showcase + reload persistence
        checks_run += 1
        qa_title = "Atomic replace across directories"
        qa_body = "Keep temp file in target directory so os.replace stays atomic."
        page.locator("[data-testid='discussion-title-input']").fill(qa_title)
        page.locator("[data-testid='discussion-body-input']").fill(qa_body)
        page.locator("[data-testid='discussion-submit-btn']").click()

        qa_list = page.locator("[data-testid='discussion-qa-list']")
        qa_list.wait_for(state="visible", timeout=5000)
        if qa_title not in qa_list.inner_text():
            failures.append(
                CheckFailure("Discussion", route, vp_label, "light", "Posted Q&A title missing from list")
            )

        upvote_btn = qa_list.locator("[data-testid='discussion-upvote-btn']").first
        upvote_btn.click()
        page.wait_for_function(
            "() => document.querySelector('[data-testid=\"discussion-qa-list\"] [data-testid=\"discussion-upvote-btn\"]')?.getAttribute('aria-pressed') === 'true'",
            timeout=5000,
        )
        if upvote_btn.inner_text().strip() != "1":
            failures.append(
                CheckFailure("Discussion", route, vp_label, "light", f"Expected upvote count '1', got {upvote_btn.inner_text().strip()!r}")
            )

        showcase_title = "Tempfile + fsync + os.replace"
        showcase_body = "Uses NamedTemporaryFile(dir=target.parent, delete=False)."
        page.locator("[data-testid='discussion-title-input']").fill(showcase_title)
        page.locator("[data-testid='discussion-body-input']").fill(showcase_body)
        page.locator("[data-testid='discussion-showcase-checkbox']").check()
        page.locator("[data-testid='discussion-submit-btn']").click()

        showcase_list = page.locator("[data-testid='discussion-showcase-list']")
        showcase_list.wait_for(state="visible", timeout=5000)
        if showcase_title not in showcase_list.inner_text():
            failures.append(
                CheckFailure("Discussion", route, vp_label, "light", "Posted Solution Showcase missing from expanded list")
            )

        page.wait_for_timeout(300)
        page.reload(wait_until="load", timeout=20000)
        page.locator("#studio-left-tab-discussion").click()
        qa_list.wait_for(state="visible", timeout=5000)
        if qa_title not in qa_list.inner_text():
            failures.append(
                CheckFailure("DiscussionPersistence", route, vp_label, "light", "Q&A post did not persist across reload")
            )
        persisted_upvote = qa_list.locator("[data-testid='discussion-upvote-btn']").first
        if persisted_upvote.get_attribute("aria-pressed") != "true" or persisted_upvote.inner_text().strip() != "1":
            failures.append(
                CheckFailure("DiscussionPersistence", route, vp_label, "light", "Q&A upvote did not persist across reload")
            )

        showcase_toggle.click()
        showcase_list.wait_for(state="visible", timeout=5000)
        if showcase_title not in showcase_list.inner_text():
            failures.append(
                CheckFailure("DiscussionPersistence", route, vp_label, "light", "Solution Showcase did not persist across reload")
            )

        if console_errors or page_errors or bad_responses:
            failures.append(
                CheckFailure(
                    "DiscussionErrors",
                    route,
                    vp_label,
                    "light",
                    f"console={console_errors} page={page_errors} http={bad_responses}",
                )
            )
    finally:
        page.close()
        context.close()

    return checks_run


def audit_account_dialog(browser: Browser, base_url: str, failures: list[CheckFailure]) -> int:
    checks_run = 0
    for width, height in ((1440, 900), (375, 812)):
        vp_label = f"{width}x{height}"
        context = browser.new_context(
            viewport={"width": width, "height": height},
            color_scheme="dark",
            accept_downloads=True,
        )
        context.add_init_script("window.localStorage.setItem('shipmap-theme', 'dark');")
        page = context.new_page()
        console_errors: list[str] = []
        page_errors: list[str] = []
        bad_responses: list[str] = []
        attach_error_listeners(page, console_errors, page_errors, bad_responses)

        try:
            checks_run += 1
            resp = page.goto(f"{base_url}/", wait_until="load", timeout=20000)
            if resp is None or resp.status >= 400:
                failures.append(
                    CheckFailure("AccountDialog", "/", vp_label, "dark", f"HTTP {resp.status if resp else 'None'}")
                )
                continue

            trigger = page.locator("[data-testid='account-dialog-trigger']")
            trigger.wait_for(state="visible", timeout=10000)
            trigger.click()

            dialog = page.locator("[data-testid='account-sync-dialog']")
            dialog.wait_for(state="visible", timeout=5000)
            dialog.locator("[data-testid='local-data-summary']").wait_for(state="visible", timeout=5000)
            dialog.locator("[data-testid='no-cloud-api-notice']").wait_for(state="visible", timeout=5000)

            export_btn = dialog.locator("[data-testid='export-local-backup-btn']")
            export_btn.wait_for(state="visible", timeout=5000)
            with page.expect_download(timeout=5000) as dl_info:
                export_btn.click()
            download = dl_info.value
            if not (download.suggested_filename.startswith("shipmap-local-backup-") and download.suggested_filename.endswith(".json")):
                failures.append(
                    CheckFailure(
                        "AccountDialog",
                        "/",
                        vp_label,
                        "dark",
                        f"Unexpected backup filename {download.suggested_filename!r}",
                    )
                )
            dl_path = download.path()
            if dl_path:
                payload = json.loads(Path(dl_path).read_text(encoding="utf-8"))
                if "schema_version" not in payload or "workspaces" not in payload or "fsrs_cards" not in payload:
                    failures.append(
                        CheckFailure("AccountDialog", "/", vp_label, "dark", "Exported backup JSON missing expected keys")
                    )

            dialog.locator("button[aria-label='Close account dialog']").click()
            dialog.wait_for(state="hidden", timeout=5000)

            if console_errors or page_errors or bad_responses:
                failures.append(
                    CheckFailure(
                        "AccountDialogErrors",
                        "/",
                        vp_label,
                        "dark",
                        f"console={console_errors} page={page_errors} http={bad_responses}",
                    )
                )
        finally:
            page.close()
            context.close()

    return checks_run


def audit_pure_docs_no_js(browser: Browser, base_url: str, failures: list[CheckFailure]) -> int:
    checks_run = 0
    for width, height in NOJS_VIEWPORTS:
        vp_label = f"{width}x{height}"
        context: BrowserContext = browser.new_context(
            viewport={"width": width, "height": height},
            java_script_enabled=False,
        )
        try:
            for route in NOJS_ROUTES:
                checks_run += 1
                page = context.new_page()
                bad_responses: list[str] = []
                page.on("response", lambda r: bad_responses.append(f"{r.status} {r.url}") if r.status >= 400 else None)
                try:
                    resp = page.goto(f"{base_url}{route}", wait_until="load", timeout=20000)
                    if resp is None or resp.status >= 400:
                        failures.append(
                            CheckFailure("NoJS-Docs", route, vp_label, "default", f"HTTP status {resp.status if resp else 'None'}")
                        )
                        continue
                    if bad_responses:
                        failures.append(
                            CheckFailure("NoJS-Docs", route, vp_label, "default", f"HTTP>=400: {bad_responses}")
                        )

                    prose = page.locator("article.docs-prose")
                    prose.wait_for(state="visible", timeout=5000)
                    text_len = len(prose.inner_text().strip())
                    h1_text = prose.locator("h1").first.inner_text().strip()
                    if text_len < 150 or not h1_text:
                        failures.append(
                            CheckFailure(
                                "NoJS-Docs",
                                route,
                                vp_label,
                                "default",
                                f"Page content insufficient (text_len={text_len}, h1={h1_text!r})",
                            )
                        )

                    dims = page.evaluate(
                        "() => ({ sw: document.documentElement.scrollWidth, vw: window.innerWidth })"
                    )
                    if dims["sw"] > dims["vw"] + 1:
                        failures.append(
                            CheckFailure(
                                "NoJS-Overflow",
                                route,
                                vp_label,
                                "default",
                                f"scrollWidth={dims['sw']} > innerWidth={dims['vw']}",
                            )
                        )
                finally:
                    page.close()

            # Test pure-HTML navigation + <details> quiz reveal + zero-JS CSS serif toggle
            checks_run += 1
            page = context.new_page()
            try:
                page.goto(f"{base_url}/docs", wait_until="load", timeout=20000)
                page.locator("article.docs-prose a[href='/docs/tracks/05-genai-engineering']").first.click()
                page.wait_for_load_state("load")
                if not page.url.endswith("/docs/tracks/05-genai-engineering"):
                    failures.append(
                        CheckFailure("NoJS-Nav", "/docs", vp_label, "default", f"Failed link nav to track, url={page.url}")
                    )

                page.locator("article.docs-prose a[href='/docs/projects/grounded-hybrid-rag']").first.click()
                page.wait_for_load_state("load")
                if not page.url.endswith("/docs/projects/grounded-hybrid-rag"):
                    failures.append(
                        CheckFailure("NoJS-Nav", "/docs/tracks/05-genai-engineering", vp_label, "default", f"Failed link nav to project, url={page.url}")
                    )

                page.goto(f"{base_url}/docs/tracks/01-core-sde", wait_until="load", timeout=20000)
                t01_docs_text = page.locator("article.docs-prose").inner_text()
                for stg_heading in ("Stage 0: First Principles", "Stage 1: Beginner", "Stage 2: Intermediate", "Stage 3: Advanced"):
                    if stg_heading not in t01_docs_text:
                        failures.append(
                            CheckFailure(
                                "NoJS-Stages",
                                "/docs/tracks/01-core-sde",
                                vp_label,
                                "default",
                                f"Missing '{stg_heading}' heading on JS-disabled track docs",
                            )
                        )

                page.goto(f"{base_url}/docs/concepts/token-bucket-rate-limiting", wait_until="load", timeout=20000)
                concept_docs_text = page.locator("article.docs-prose").inner_text()
                if "In Plain English (Step-by-Step)" not in concept_docs_text:
                    failures.append(
                        CheckFailure(
                            "NoJS-Layman",
                            "/docs/concepts/token-bucket-rate-limiting",
                            vp_label,
                            "default",
                            "Expected 'In Plain English (Step-by-Step)' section on JS-disabled concept docs",
                        )
                    )

                page.goto(f"{base_url}/docs/concepts/atomic-file-writes", wait_until="load", timeout=20000)
                quiz_details = page.locator("article.docs-prose details").first
                if quiz_details.get_attribute("open") is not None:
                    failures.append(
                        CheckFailure("NoJS-Quiz", "/docs/concepts/atomic-file-writes", vp_label, "default", "Quiz <details> should start closed")
                    )
                quiz_details.locator("summary").click()
                if quiz_details.get_attribute("open") is None:
                    failures.append(
                        CheckFailure("NoJS-Quiz", "/docs/concepts/atomic-file-writes", vp_label, "default", "Clicking <summary> did not open <details>")
                    )

                toggle_input = page.locator("#docs-serif-toggle")
                toggle_label = page.locator("label[for='docs-serif-toggle']")
                if toggle_input.is_checked():
                    failures.append(
                        CheckFailure("NoJS-Serif", "/docs/concepts/atomic-file-writes", vp_label, "default", "#docs-serif-toggle should start unchecked")
                    )
                toggle_label.click()
                if not toggle_input.is_checked():
                    failures.append(
                        CheckFailure("NoJS-Serif", "/docs/concepts/atomic-file-writes", vp_label, "default", "Clicking label did not check #docs-serif-toggle with JS disabled")
                    )
                font_family = page.locator(".docs-prose").evaluate(
                    "el => window.getComputedStyle(el).fontFamily"
                )
                if "newsreader" not in font_family.lower():
                    failures.append(
                        CheckFailure(
                            "NoJS-Serif",
                            "/docs/concepts/atomic-file-writes",
                            vp_label,
                            "default",
                            f"Expected .docs-prose computed fontFamily to include Newsreader, got {font_family!r}",
                        )
                    )
            finally:
                page.close()
        finally:
            context.close()
    return checks_run


def http_get_body(url: str) -> tuple[int, dict[str, str], str]:
    req = urllib.request.Request(url, method="GET")
    with NO_PROXY_OPENER.open(req, timeout=10.0) as resp:
        headers = {k.lower(): v for k, v in resp.headers.items()}
        body = resp.read().decode("utf-8", errors="replace")
        return int(resp.status), headers, body


def audit_admin_unconfigured(browser: Browser, base_url: str, failures: list[CheckFailure]) -> int:
    checks_run = 0

    # 1. Verify /api/auth/me returns 200 OK unconfigured state
    checks_run += 1
    try:
        status, headers, body = http_get_body(f"{base_url}/api/auth/me")
        if status != 200:
            failures.append(
                CheckFailure("AdminAuthMe", "/api/auth/me", "http", "n/a", f"Expected 200, got {status}")
            )
        else:
            cache_control = headers.get("cache-control", "")
            if "no-store" not in cache_control.lower():
                failures.append(
                    CheckFailure(
                        "AdminAuthMe",
                        "/api/auth/me",
                        "http",
                        "n/a",
                        f"Expected Cache-Control containing 'no-store', got {cache_control!r}",
                    )
                )
            payload = json.loads(body)
            expected_payload = {"configured": False, "authenticated": False, "user": None}
            if payload != expected_payload:
                failures.append(
                    CheckFailure(
                        "AdminAuthMe",
                        "/api/auth/me",
                        "http",
                        "n/a",
                        f"Expected {expected_payload!r}, got {payload!r}",
                    )
                )
    except Exception as exc:  # noqa: BLE001
        failures.append(CheckFailure("AdminAuthMe", "/api/auth/me", "http", "n/a", str(exc)))

    # 2. Verify /robots.txt disallows /admin
    checks_run += 1
    try:
        status, _headers, body = http_get_body(f"{base_url}/robots.txt")
        if status != 200:
            failures.append(
                CheckFailure("Robots", "/robots.txt", "http", "n/a", f"Expected 200, got {status}")
            )
        elif "disallow: /admin" not in body.lower():
            failures.append(
                CheckFailure(
                    "Robots",
                    "/robots.txt",
                    "http",
                    "n/a",
                    f"Expected 'Disallow: /admin' in /robots.txt, got: {body!r}",
                )
            )
    except Exception as exc:  # noqa: BLE001
        failures.append(CheckFailure("Robots", "/robots.txt", "http", "n/a", str(exc)))

    # 3. Verify /admin graceful unconfigured card, zero leaked secrets, nav state & Return to Explorer
    secret_env_keys = (
        "AUTH0_CLIENT_SECRET",
        "AUTH0_SECRET",
        "CLOUDFLARE_API_TOKEN",
        "CLOUDFLARE_D1_API_TOKEN",
    )
    forbidden_markers = ("BEGIN PRIVATE KEY", "AUTH0_CLIENT_SECRET=", "AUTH0_SECRET=", "CLOUDFLARE_API_TOKEN=")

    for (width, height), theme in (((1440, 900), "dark"), ((375, 812), "light")):
        checks_run += 1
        vp_label = f"{width}x{height}"
        context = browser.new_context(
            viewport={"width": width, "height": height},
            color_scheme=theme,
        )
        context.add_init_script(f"window.localStorage.setItem('shipmap-theme', '{theme}');")
        page = context.new_page()
        console_errors: list[str] = []
        page_errors: list[str] = []
        bad_responses: list[str] = []
        attach_error_listeners(page, console_errors, page_errors, bad_responses)

        try:
            resp = page.goto(f"{base_url}/admin", wait_until="load", timeout=20000)
            if resp is None or resp.status >= 400:
                failures.append(
                    CheckFailure(
                        "AdminUnconfigured",
                        "/admin",
                        vp_label,
                        theme,
                        f"HTTP status {resp.status if resp else 'None'}",
                    )
                )
                continue

            card = page.locator("[data-testid='admin-unconfigured-card']")
            card.wait_for(state="visible", timeout=10000)
            card_text = card.inner_text()
            for expected_label in (
                "AUTH0_DOMAIN",
                "AUTH0_CLIENT_ID",
                "AUTH0_CLIENT_SECRET",
                "AUTH0_SECRET",
                "CLOUDFLARE_D1_REST",
                "D1_OR_SQLITE_ACTIVE",
                "Not Configured",
            ):
                if expected_label not in card_text:
                    failures.append(
                        CheckFailure(
                            "AdminUnconfigured",
                            "/admin",
                            vp_label,
                            theme,
                            f"Missing expected status label {expected_label!r}",
                        )
                    )

            html_content = page.content()
            for marker in forbidden_markers:
                if marker in html_content:
                    failures.append(
                        CheckFailure(
                            "AdminSecretLeak",
                            "/admin",
                            vp_label,
                            theme,
                            f"Found forbidden secret marker {marker!r} in /admin HTML",
                        )
                    )
            for key in secret_env_keys:
                val = os.environ.get(key, "").strip()
                if len(val) >= 6 and val in html_content:
                    failures.append(
                        CheckFailure(
                            "AdminSecretLeak",
                            "/admin",
                            vp_label,
                            theme,
                            f"Environment secret {key} value leaked in /admin HTML",
                        )
                    )

            explorer_link = page.locator("nav[aria-label='Primary navigation'] a[href='/']")
            if explorer_link.get_attribute("aria-current") == "page":
                failures.append(
                    CheckFailure(
                        "AdminNav",
                        "/admin",
                        vp_label,
                        theme,
                        "Explorer nav link must NOT have aria-current='page' on /admin",
                    )
                )

            return_link = card.locator("a[href='/']", has_text="Return to Explorer")
            return_link.wait_for(state="visible", timeout=5000)
            return_link.click()
            page.wait_for_url(f"{base_url}/", timeout=15000)
            page.locator(".react-flow__node").first.wait_for(state="visible", timeout=10000)

            if explorer_link.get_attribute("aria-current") != "page":
                failures.append(
                    CheckFailure(
                        "AdminNav",
                        "/",
                        vp_label,
                        theme,
                        "Explorer nav link should have aria-current='page' after returning to /",
                    )
                )

            if console_errors or page_errors or bad_responses:
                failures.append(
                    CheckFailure(
                        "AdminErrors",
                        "/admin",
                        vp_label,
                        theme,
                        f"console={console_errors} page={page_errors} http={bad_responses}",
                    )
                )
        finally:
            page.close()
            context.close()

    return checks_run


def run_all_checks(base_url: str) -> tuple[bool, dict[str, int], list[CheckFailure]]:
    failures: list[CheckFailure] = []
    coop_coep_count = verify_coop_coep_headers(base_url, failures)

    with sync_playwright() as p:
        browser = p.chromium.launch(
            headless=True,
            args=["--no-proxy-server"],
            env=build_clean_env(),
        )
        try:
            responsive_checks = audit_responsive_routes(browser, base_url, failures)
            explorer_checks = audit_interactive_explorer(browser, base_url, failures)
            review_checks = audit_daily_review(browser, base_url, failures)
            discussion_checks = audit_studio_discussion(browser, base_url, failures)
            account_dialog_checks = audit_account_dialog(browser, base_url, failures)
            admin_checks = audit_admin_unconfigured(browser, base_url, failures)
            nojs_checks = audit_pure_docs_no_js(browser, base_url, failures)
        finally:
            browser.close()

    stats = {
        "coop_coep_routes": coop_coep_count,
        "responsive_matrix_checks": responsive_checks,
        "explorer_checks": explorer_checks,
        "review_checks": review_checks,
        "discussion_checks": discussion_checks,
        "account_dialog_checks": account_dialog_checks,
        "admin_checks": admin_checks,
        "nojs_docs_checks": nojs_checks,
    }
    return len(failures) == 0, stats, failures


def parse_args(argv: Iterable[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Run Playwright responsive, theme, no-JS docs, and COOP/COEP checks for ShipMap."
    )
    parser.add_argument(
        "--base-url",
        default="http://127.0.0.1:3000",
        help="Target base URL when using an already-running Next.js server (default: http://127.0.0.1:3000).",
    )
    parser.add_argument(
        "--start-server",
        action="store_true",
        help="Spawn `npm --prefix apps/web run start -- --port <free-port>` and terminate it cleanly on exit.",
    )
    parser.add_argument(
        "--timeout",
        type=float,
        default=45.0,
        help="Startup timeout in seconds when --start-server is enabled (default: 45).",
    )
    return parser.parse_args(list(argv) if argv is not None else None)


def main(argv: Iterable[str] | None = None) -> int:
    args = parse_args(argv)
    proc: subprocess.Popen[str] | None = None
    try:
        if args.start_server:
            port = find_free_port()
            base_url = f"http://127.0.0.1:{port}"
            proc = start_web_server(port, timeout_s=args.timeout)
        else:
            base_url = args.base_url.rstrip("/")

        ok, stats, failures = run_all_checks(base_url)
    except Exception as exc:  # noqa: BLE001
        print(f"Browser verification ERROR: {exc}", file=sys.stderr)
        return 1
    finally:
        stop_web_server(proc)

    if ok:
        print(
            "Browser verification PASSED: "
            f"COOP/COEP={stats['coop_coep_routes']} routes, "
            f"responsive_matrix={stats['responsive_matrix_checks']} checks "
            f"({len(THEMES)} themes x {len(VIEWPORTS)} viewports x {len(AUDIT_ROUTES)} routes), "
            f"explorer_interactive={stats['explorer_checks']} suites, "
            f"daily_review={stats['review_checks']} checks, "
            f"studio_discussion={stats['discussion_checks']} checks, "
            f"account_dialog={stats['account_dialog_checks']} checks, "
            f"admin_unconfigured={stats['admin_checks']} checks, "
            f"nojs_docs={stats['nojs_docs_checks']} checks."
        )
        return 0

    print(f"Browser verification FAILED ({len(failures)} issue(s)):", file=sys.stderr)
    for item in failures:
        print(f"  - {item.format()}", file=sys.stderr)
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
