"""Black-box Playwright & HTTP browser verification tests for ShipMap Phase 1."""

from __future__ import annotations

import io
import sys
import zipfile
from pathlib import Path

import pytest
from playwright.sync_api import sync_playwright

REPO_ROOT = Path(__file__).resolve().parent.parent
SCRIPTS_DIR = REPO_ROOT / "scripts"
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

from verify_browser import (  # noqa: E402
    NO_PROXY_OPENER,
    build_clean_env,
    find_free_port,
    http_get_headers,
    run_all_checks,
    start_web_server,
    stop_web_server,
)


@pytest.fixture(scope="module")
def live_server() -> str:
    port = find_free_port()
    proc = start_web_server(port, timeout_s=45.0)
    try:
        yield f"http://127.0.0.1:{port}"
    finally:
        stop_web_server(proc)


def test_verify_browser_suite_passes(live_server: str) -> None:
    ok, stats, failures = run_all_checks(live_server)
    assert ok, "Browser verification failures:\n" + "\n".join(f.format() for f in failures)
    assert stats["responsive_matrix_checks"] == 32  # 2 themes * 4 viewports * 4 routes
    assert stats["coop_coep_routes"] == 3
    assert stats["explorer_checks"] >= 8
    assert stats["nojs_docs_checks"] >= 8


def test_home_explorer_r2_composed_tracks_and_concept_disclosure(live_server: str) -> None:
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True, args=["--no-proxy-server"], env=build_clean_env())
        context = browser.new_context(viewport={"width": 1440, "height": 900}, color_scheme="dark")
        page = context.new_page()
        console_errors: list[str] = []
        page_errors: list[str] = []
        page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: page_errors.append(str(e)))

        try:
            resp = page.goto(f"{live_server}/", wait_until="load", timeout=20000)
            assert resp is not None and resp.status == 200
            page.locator(".react-flow__node").first.wait_for(state="visible", timeout=10000)

            # Plain-language thesis directly paired with interactive explorer
            h1 = page.locator("h1").first
            assert "AI does not teach on ShipMap." in h1.inner_text()

            # Track Selector: All Tracks + 10 tracks (00..09)
            track_selector = page.locator("section[aria-label='Track selector']")
            track_buttons = track_selector.locator("button")
            assert track_buttons.count() == 11
            selector_text = track_selector.inner_text()
            assert "All Tracks (Overview)" in selector_text
            for num in [f"{i:02d}" for i in range(10)]:
                assert num in selector_text

            # Select Track 00 and verify preview + operable +n concept disclosure when >3 concepts
            track_selector.locator("button", has_text="Shared Engineering Foundation").click()
            preview = page.locator("section[aria-label='Live exercise preview']")
            preview.wait_for(state="visible", timeout=5000)

            # Find an exercise with a +n disclosure button across active tracks or exercises
            found_disclosure = False
            for track_label in ("Shared Engineering Foundation", "Gen AI Engineering", "Benchmark & Evaluation Engineering"):
                track_selector.locator("button", has_text=track_label).click()
                tabs = preview.locator("[role='tab']")
                for idx in range(tabs.count()):
                    tabs.nth(idx).click()
                    plus_btn = preview.locator("button[aria-label^='Show '][aria-label$='more concepts']")
                    if plus_btn.count() > 0:
                        plus_btn.first.click()
                        show_less = preview.locator("button", has_text="Show less")
                        show_less.wait_for(state="visible", timeout=3000)
                        show_less.click()
                        assert plus_btn.count() > 0
                        found_disclosure = True
                        break
                if found_disclosure:
                    break
            assert found_disclosure, "Expected at least one exercise to exercise operable +n concept disclosure"

            # Dual View Toggle & Ctrl+K Command Search
            mode_group = page.locator("[role='group'][aria-label='Curriculum display mode']")
            mode_group.locator("button", has_text="Curriculum Table").click()
            table = page.locator("section[aria-label='Curriculum table'] table")
            table.wait_for(state="visible", timeout=5000)
            assert table.locator(".tabular-nums").count() > 0

            mode_group.locator("button", has_text="Graph View").click()
            page.locator(".react-flow__node").first.wait_for(state="visible", timeout=5000)

            page.keyboard.press("Control+k")
            dialog = page.locator("[role='dialog']")
            dialog.wait_for(state="visible", timeout=5000)
            dialog.locator("input[type='search']").fill("pass@k")
            options = dialog.locator("[role='option']")
            assert options.count() >= 1
            page.keyboard.press("Escape")
            dialog.wait_for(state="hidden", timeout=5000)

            assert not console_errors
            assert not page_errors
        finally:
            context.close()
            browser.close()


def test_project_overview_sections_and_zip_downloads(live_server: str) -> None:
    project_url = f"{live_server}/tracks/05-genai-engineering/grounded-hybrid-rag"
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True, args=["--no-proxy-server"], env=build_clean_env())
        context = browser.new_context(viewport={"width": 1280, "height": 900}, color_scheme="light")
        page = context.new_page()
        try:
            resp = page.goto(project_url, wait_until="load", timeout=20000)
            assert resp is not None and resp.status == 200

            body_text_lower = page.locator("main").inner_text().lower()
            for expected in (
                "grounded hybrid rag with citation verification",
                "builds on:",
                "first pass",
                "exercise sequence",
                "final capstone integration",
                "read & investigate",
            ):
                assert expected in body_text_lower, f"Missing section/text {expected!r} on project overview"

            md_href = page.locator("a[href='/exports/shipmap-markdown.zip']").get_attribute("href")
            obs_href = page.locator("a[href='/exports/shipmap-obsidian.zip']").get_attribute("href")
            assert md_href == "/exports/shipmap-markdown.zip"
            assert obs_href == "/exports/shipmap-obsidian.zip"
        finally:
            context.close()
            browser.close()

    # Verify HTTP 200 + valid ZIP magic bytes and archive contents
    for path in ("/exports/shipmap-markdown.zip", "/exports/shipmap-obsidian.zip"):
        with NO_PROXY_OPENER.open(f"{live_server}{path}", timeout=10.0) as resp:
            assert resp.status == 200
            payload = resp.read()
        assert payload[:4] == b"PK\x03\x04", f"{path} did not return valid ZIP magic bytes"
        with zipfile.ZipFile(io.BytesIO(payload), "r") as zf:
            assert "README.md" in zf.namelist()


def test_pure_docs_zero_js_mode_and_responsive_overflow(live_server: str) -> None:
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True, args=["--no-proxy-server"], env=build_clean_env())
        for width, height in ((375, 812), (1440, 900)):
            context = browser.new_context(
                viewport={"width": width, "height": height},
                java_script_enabled=False,
            )
            page = context.new_page()
            try:
                resp = page.goto(f"{live_server}/docs", wait_until="load", timeout=20000)
                assert resp is not None and resp.status == 200
                dims = page.evaluate(
                    "() => ({ sw: document.documentElement.scrollWidth, vw: window.innerWidth })"
                )
                assert dims["sw"] <= dims["vw"] + 1

                # Pure HTML link navigation without JS
                page.locator("article.docs-prose a[href='/docs/concepts/atomic-file-writes']").first.click()
                page.wait_for_load_state("load")
                assert page.url.endswith("/docs/concepts/atomic-file-writes")

                # Native <details> quiz reveal without JS
                quiz_details = page.locator("article.docs-prose details").first
                assert quiz_details.get_attribute("open") is None
                quiz_details.locator("summary").click()
                assert quiz_details.get_attribute("open") is not None

                # Zero-JS CSS :has(#docs-serif-toggle:checked) serif toggle
                toggle_input = page.locator("#docs-serif-toggle")
                assert not toggle_input.is_checked()
                page.locator("label[for='docs-serif-toggle']").click()
                assert toggle_input.is_checked()
                font_family = page.locator(".docs-prose").evaluate(
                    "el => window.getComputedStyle(el).fontFamily"
                )
                assert "newsreader" in font_family.lower()
            finally:
                context.close()
        browser.close()


def test_coop_coep_headers_scoped_to_studio_only(live_server: str) -> None:
    status, studio_headers = http_get_headers(f"{live_server}/studio/probe")
    assert status == 200
    assert studio_headers.get("cross-origin-opener-policy") == "same-origin"
    assert studio_headers.get("cross-origin-embedder-policy") == "require-corp"

    for route in ("/", "/docs"):
        route_status, headers = http_get_headers(f"{live_server}{route}")
        assert route_status == 200
        assert headers.get("cross-origin-embedder-policy", "").lower() != "require-corp"
