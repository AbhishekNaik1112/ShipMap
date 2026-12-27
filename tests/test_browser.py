"""Black-box Playwright & HTTP browser verification tests for ShipMap Phase 1, Phase 2 & Phase 3."""

from __future__ import annotations

import io
import json
import re
import sqlite3
import sys
import zipfile
from pathlib import Path

import pytest
from playwright.sync_api import expect, sync_playwright

REPO_ROOT = Path(__file__).resolve().parent.parent
SCRIPTS_DIR = REPO_ROOT / "scripts"
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

from verify_browser import (  # noqa: E402
    AUDIT_ROUTES,
    DOM_CLIPPING_AND_OVERFLOW_JS,
    NO_PROXY_OPENER,
    THEMES,
    VIEWPORTS,
    build_clean_env,
    ensure_local_sqlite_db,
    find_free_port,
    get_expected_quiz_card_count,
    http_get_body,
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
    assert stats["coop_coep_routes"] == 5
    assert stats["responsive_matrix_checks"] == len(THEMES) * len(VIEWPORTS) * len(AUDIT_ROUTES)
    assert stats["explorer_checks"] == 8
    assert stats["review_checks"] == 3
    assert stats["discussion_checks"] == 3
    assert stats["account_dialog_checks"] == 2
    assert stats["admin_checks"] == 4
    assert stats["nojs_docs_checks"] == 8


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

            # Find an exercise with a +n disclosure button across Beginner/Intermediate fixture exercises
            page.locator("section[aria-label='Stage filter'] button", has_text="1. Beginner").click()
            found_disclosure = False
            for track_label in ("Core SDE / SWE", "Shared Engineering Foundation"):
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
    for studio_route in (
        "/studio",
        "/studio/probe",
        "/studio/cli-http-task-runner/01-atomic-task-store",
    ):
        status, studio_headers = http_get_headers(f"{live_server}{studio_route}")
        assert status == 200
        assert studio_headers.get("cross-origin-opener-policy") == "same-origin"
        assert studio_headers.get("cross-origin-embedder-policy") == "require-corp"

    for route in ("/", "/docs"):
        route_status, headers = http_get_headers(f"{live_server}{route}")
        assert route_status == 200
        assert headers.get("cross-origin-embedder-policy", "").lower() != "require-corp"

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True, args=["--no-proxy-server"], env=build_clean_env())
        context = browser.new_context(viewport={"width": 1440, "height": 900})
        page = context.new_page()
        try:
            resp = page.goto(
                f"{live_server}/studio/cli-http-task-runner/01-atomic-task-store",
                wait_until="load",
                timeout=20000,
            )
            assert resp is not None and resp.status == 200
            assert page.evaluate("() => window.crossOriginIsolated") is True
        finally:
            context.close()
            browser.close()


def _build_minimal_pdf_bytes() -> bytes:
    """Construct a valid single-page PDF with exact xref byte offsets."""
    objects = [
        b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
        b"2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
        (
            b"3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
            b"/Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n"
        ),
        b"4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
    ]
    stream_body = b"BT /F1 14 Tf 72 720 Td (ShipMap Local PDF Test) Tj ET\n"
    objects.append(
        f"5 0 obj\n<< /Length {len(stream_body)} >>\nstream\n".encode("ascii")
        + stream_body
        + b"endstream\nendobj\n"
    )

    header = b"%PDF-1.4\n"
    buf = bytearray(header)
    offsets: list[int] = [0]
    for obj in objects:
        offsets.append(len(buf))
        buf.extend(obj)

    xref_offset = len(buf)
    buf.extend(f"xref\n0 {len(offsets)}\n".encode("ascii"))
    buf.extend(b"0000000000 65535 f \n")
    for off in offsets[1:]:
        buf.extend(f"{off:010d} 00000 n \n".encode("ascii"))

    buf.extend(
        (
            f"trailer\n<< /Size {len(offsets)} /Root 1 0 R >>\n"
            f"startxref\n{xref_offset}\n%%EOF\n"
        ).encode("ascii")
    )
    return bytes(buf)


def test_studio_navigation_and_launcher_index(live_server: str) -> None:
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True, args=["--no-proxy-server"], env=build_clean_env())
        context = browser.new_context(viewport={"width": 1440, "height": 900}, color_scheme="dark")
        page = context.new_page()
        console_errors: list[str] = []
        page_errors: list[str] = []
        bad_responses: list[str] = []
        page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: page_errors.append(str(e)))
        page.on(
            "response",
            lambda r: bad_responses.append(f"{r.status} {r.url}") if r.status >= 400 else None,
        )

        try:
            # 1. Explorer "Open in Studio" navigation (filter to Beginner stage for cli-http-task-runner)
            page.goto(f"{live_server}/", wait_until="load", timeout=20000)
            page.locator(".react-flow__node").first.wait_for(state="visible", timeout=10000)
            page.locator("section[aria-label='Stage filter'] button", has_text="1. Beginner").click()
            track_selector = page.locator("section[aria-label='Track selector']")
            track_selector.locator("button", has_text="Shared Engineering Foundation").click()
            preview = page.locator("section[aria-label='Live exercise preview']")
            preview.wait_for(state="visible", timeout=5000)
            preview.locator("a", has_text="Open in Studio").click()
            page.wait_for_url("**/studio/cli-http-task-runner/01-atomic-task-store", timeout=15000)
            page.locator("[data-testid='studio-workbench']").wait_for(state="visible", timeout=10000)

            # 2. Project Overview "Launch Studio" & "Open in Studio" navigation
            page.goto(
                f"{live_server}/tracks/00-foundation/cli-http-task-runner",
                wait_until="load",
                timeout=20000,
            )
            assert page.locator("a", has_text="Open in Studio").count() >= 3
            page.locator("a", has_text="Launch Studio").click()
            page.wait_for_url("**/studio/cli-http-task-runner/01-atomic-task-store", timeout=15000)
            page.locator("[data-testid='studio-workbench']").wait_for(state="visible", timeout=10000)

            # 3. /studio launcher index lists all curriculum projects and exercises cleanly
            with sqlite3.connect(REPO_ROOT / "dist" / "shipmap_local.db") as conn:
                expected_projects = int(conn.execute("SELECT COUNT(*) FROM projects").fetchone()[0])
                expected_exercises = int(conn.execute("SELECT COUNT(*) FROM exercises").fetchone()[0])
            page.goto(f"{live_server}/studio", wait_until="load", timeout=20000)
            assert page.locator("h1").first.inner_text().strip() == "Focus Studio"
            studio_index = page.locator("section[aria-label='Studio projects and exercises']")
            assert studio_index.locator("article").count() == expected_projects
            assert studio_index.locator("a", has_text="Open in Studio").count() == expected_exercises
            dims = page.evaluate("() => ({ sw: document.documentElement.scrollWidth, vw: window.innerWidth })")
            assert dims["sw"] <= dims["vw"] + 1

            assert not console_errors
            assert not page_errors
            assert not bad_responses
        finally:
            context.close()
            browser.close()


def test_studio_left_pane_tabs_quiz_and_notes_wikilinks(live_server: str) -> None:
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True, args=["--no-proxy-server"], env=build_clean_env())
        context = browser.new_context(viewport={"width": 1440, "height": 900}, color_scheme="light")
        page = context.new_page()
        try:
            page.goto(
                f"{live_server}/studio/cli-http-task-runner/01-atomic-task-store",
                wait_until="load",
                timeout=20000,
            )
            left_pane = page.locator("section[aria-label='Exercise specification and learning resources']")
            left_pane.wait_for(state="visible", timeout=10000)

            # Plain English tab is first in tablist, while Task remains selected by default
            left_tabs = left_pane.locator("[role='tablist'] [role='tab']")
            assert left_tabs.first.get_attribute("id") == "studio-left-tab-plain_english"
            assert left_pane.locator("#studio-left-tab-task").get_attribute("aria-selected") == "true"

            # Task tab (default)
            assert left_pane.locator("section[aria-label='Try First']").is_visible()
            assert left_pane.locator("section[aria-label='Explicit Scope Guardrails']").is_visible()
            assert left_pane.locator("section[aria-label='Verification Spec']").is_visible()

            # Plain English tab -> step-by-step walkthrough + CTA back to Task
            left_pane.locator("#studio-left-tab-plain_english").click()
            left_pane.locator("section[aria-label='In Plain English summary']").wait_for(
                state="visible", timeout=5000
            )
            walkthrough = left_pane.locator("section[aria-label='Step-by-step plain-English walkthrough']")
            walkthrough.wait_for(state="visible", timeout=5000)
            assert walkthrough.locator("ol > li").count() >= 1
            left_pane.locator("button", has_text="Ready to Code — Open Task Spec").click()
            assert left_pane.locator("#studio-left-tab-task").get_attribute("aria-selected") == "true"

            # Concepts & Sources tab -> book citation BYO-PDF button
            left_pane.locator("#studio-left-tab-concepts").click()
            left_pane.locator("button", has_text="Open in BYO-PDF Drawer").first.wait_for(
                state="visible", timeout=5000
            )

            # Quiz tab -> reveal answer + Got it tally update
            left_pane.locator("#studio-left-tab-quiz").click()
            left_pane.get_by_text("Got it: 0", exact=True).wait_for(state="visible", timeout=5000)
            left_pane.locator("button", has_text="Reveal Answer").first.click()
            left_pane.get_by_text("Expected Answer:").first.wait_for(state="visible", timeout=5000)
            assert "Expected Answer:" in left_pane.inner_text()
            assert "Common Misconception:" in left_pane.inner_text()
            left_pane.locator("button", has_text="Got it").first.click()
            left_pane.get_by_text("Got it: 1", exact=True).wait_for(state="visible", timeout=5000)

            # Notes tab -> Exercise/Project toggle + [[slug]] preview link
            left_pane.locator("#studio-left-tab-notes").click()
            proj_note_btn = left_pane.locator("button", has_text="Project Note")
            proj_note_btn.click()
            expect(proj_note_btn).to_have_attribute("aria-pressed", "true", timeout=5000)
            left_pane.locator("textarea[aria-label='Project Markdown notes']").fill(
                "Architecture note across exercises."
            )

            ex_note_btn = left_pane.locator("button", has_text="Exercise Note")
            ex_note_btn.click()
            expect(ex_note_btn).to_have_attribute("aria-pressed", "true", timeout=5000)
            ex_textarea = left_pane.locator("textarea[aria-label='Exercise Markdown notes']")
            ex_textarea.fill("See [[cli-http-task-runner]] and [[atomic-file-writes]].")
            ex_textarea.blur()
            left_pane.locator("span", has_text="Saved locally").wait_for(state="visible", timeout=5000)

            left_pane.locator("button", has_text="Preview").click()
            proj_link = left_pane.locator(
                ".docs-prose a[href='/tracks/00-foundation/cli-http-task-runner']"
            )
            proj_link.wait_for(state="visible", timeout=5000)
            assert left_pane.locator(
                ".docs-prose a[href='/docs/concepts/atomic-file-writes']"
            ).is_visible()
        finally:
            context.close()
            browser.close()


def test_studio_editor_cm6_vim_snapshots_merge_and_reload_persistence(live_server: str) -> None:
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True, args=["--no-proxy-server"], env=build_clean_env())
        context = browser.new_context(viewport={"width": 1440, "height": 900}, color_scheme="dark")
        page = context.new_page()
        try:
            page.goto(
                f"{live_server}/studio/cli-http-task-runner/01-atomic-task-store",
                wait_until="load",
                timeout=20000,
            )
            editor_host = page.locator("[data-testid='codemirror-editor']")
            cm_content = editor_host.locator(".cm-content")
            cm_content.wait_for(state="visible", timeout=10000)

            # Verify read-only test file tab switches cleanly
            page.locator(
                "section[aria-label='Code editor workspace'] [role='tab']",
                has_text="test_task_store.py",
            ).click()
            expect(editor_host).to_have_attribute("data-readonly", "true", timeout=5000)
            page.locator(
                "section[aria-label='Code editor workspace'] [role='tab']",
                has_text=re.compile(r"^\s*task_store\.py\s*$"),
            ).click()
            expect(editor_host).to_have_attribute("data-readonly", "false", timeout=5000)

            # Edit starter file in Standard mode and Send to Notes
            cm_content.click()
            page.keyboard.press("Home")
            page.keyboard.type("# studio-marker-v1 ")
            assert "# studio-marker-v1" in cm_content.inner_text()

            page.locator("button", has_text="Send to Notes").click()
            notes_box = page.locator("textarea[aria-label='Exercise Markdown notes']")
            notes_box.wait_for(state="visible", timeout=5000)
            expect(notes_box).to_have_value(re.compile(r"starter/task_store\.py#L"), timeout=5000)
            notes_val = notes_box.input_value()
            assert "starter/task_store.py#L" in notes_val
            assert "# studio-marker-v1" in notes_val

            # Save named snapshot "v1-checkpoint"
            page.locator("button", has_text="Snapshots").click()
            dialog = page.locator("[role='dialog']")
            dialog.wait_for(state="visible", timeout=5000)
            dialog.locator("input[aria-label='Snapshot name']").fill("v1-checkpoint")
            dialog.locator("button", has_text="Save Snapshot").click()
            dialog.locator("aside[aria-label='Saved snapshots']", has_text="v1-checkpoint").wait_for(
                state="visible", timeout=5000
            )
            dialog.locator("button[aria-label='Close snapshots drawer']").click()
            dialog.wait_for(state="hidden", timeout=5000)

            # Edit buffer further so diff exists
            cm_content.click()
            page.keyboard.press("Home")
            page.keyboard.type("# studio-marker-v2-dirty ")
            assert "# studio-marker-v2-dirty" in cm_content.inner_text()

            # Reopen Snapshots -> verify MergeView -> 1-click Revert
            page.locator("button", has_text="Snapshots").click()
            dialog.wait_for(state="visible", timeout=5000)
            dialog.locator("[data-testid='snapshot-merge-view'] .cm-mergeView").wait_for(
                state="visible", timeout=5000
            )
            dialog.locator("button", has_text="Revert Workspace to Snapshot").click()
            dialog.wait_for(state="hidden", timeout=5000)

            reverted_text = cm_content.inner_text()
            assert "# studio-marker-v1" in reverted_text
            assert "# studio-marker-v2-dirty" not in reverted_text

            # Toggle Vim mode ON -> VIM badge visible
            vim_badge = page.locator("[data-testid='vim-mode-badge']")
            assert vim_badge.inner_text().strip() == "STD"
            vim_badge.click()
            assert vim_badge.inner_text().strip() == "VIM"
            assert editor_host.get_attribute("data-vim-mode") == "true"

            # Wait briefly for IndexedDB flush then reload and verify persistence
            page.wait_for_timeout(450)
            page.reload(wait_until="load", timeout=20000)
            cm_content.wait_for(state="visible", timeout=10000)
            assert "# studio-marker-v1" in cm_content.inner_text()
            assert page.locator("[data-testid='vim-mode-badge']").inner_text().strip() == "VIM"
        finally:
            context.close()
            browser.close()


def test_studio_byo_pdf_drawer_zero_upload_and_invert_toggle(live_server: str) -> None:
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True, args=["--no-proxy-server"], env=build_clean_env())
        context = browser.new_context(viewport={"width": 1440, "height": 900}, color_scheme="dark")
        page = context.new_page()
        mutation_requests: list[str] = []
        page.on(
            "request",
            lambda req: mutation_requests.append(f"{req.method} {req.url}")
            if req.method not in ("GET", "HEAD")
            else None,
        )

        try:
            page.goto(
                f"{live_server}/studio/cli-http-task-runner/01-atomic-task-store",
                wait_until="load",
                timeout=20000,
            )
            page.locator("[data-testid='open-pdf-drawer-btn']").click()
            dialog = page.locator("[role='dialog']")
            dialog.wait_for(state="visible", timeout=5000)

            db_path = ensure_local_sqlite_db()
            with sqlite3.connect(db_path) as conn:
                expected_book_count = int(
                    conn.execute("SELECT COUNT(*) FROM sources WHERE type = 'book'").fetchone()[0]
                )
            assert expected_book_count >= 8

            book_select = dialog.locator("#byo-pdf-book-select")
            assert book_select.locator("option").count() == expected_book_count

            invert_btn = dialog.locator("button", has_text="Invert PDF:")
            initial_pressed = invert_btn.get_attribute("aria-pressed")
            invert_btn.click()
            expected_pressed = "false" if initial_pressed == "true" else "true"
            expect(invert_btn).to_have_attribute("aria-pressed", expected_pressed, timeout=5000)

            # Attach local PDF file via input[type=file] and verify zero network upload
            file_input = dialog.locator("input[aria-label='Attach local PDF file']")
            file_input.set_input_files(
                {
                    "name": "local-ref.pdf",
                    "mimeType": "application/pdf",
                    "buffer": _build_minimal_pdf_bytes(),
                }
            )
            dialog.locator("[data-testid='pdf-page-surface']").wait_for(state="visible", timeout=10000)
            dialog.locator("button", has_text="Remove PDF").wait_for(state="visible", timeout=5000)
            dialog.locator("button", has_text="Remove PDF").click()

            # Regression check: opening from a book citation and switching #byo-pdf-book-select retains selection
            dialog.locator("button[aria-label='Close BYO-PDF drawer']").click()
            dialog.wait_for(state="hidden", timeout=5000)
            left_pane = page.locator("section[aria-label='Exercise specification and learning resources']")
            left_pane.locator("#studio-left-tab-concepts").click()
            left_pane.locator("button", has_text="Open in BYO-PDF Drawer").first.click()
            dialog.wait_for(state="visible", timeout=5000)
            initial_book_id = book_select.input_value()
            option_values = book_select.locator("option").evaluate_all(
                "opts => opts.map(o => o.value)"
            )
            other_book_id = next(val for val in option_values if val != initial_book_id)
            book_select.select_option(other_book_id)
            page.wait_for_timeout(150)
            assert book_select.input_value() == other_book_id, (
                f"Expected #byo-pdf-book-select to retain {other_book_id!r}, got {book_select.input_value()!r}"
            )

            assert not mutation_requests, f"BYO-PDF drawer sent unexpected upload requests: {mutation_requests}"
        finally:
            context.close()
            browser.close()


def test_studio_runtime_panels_offline_ui_and_pglite_execution(live_server: str) -> None:
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True, args=["--no-proxy-server"], env=build_clean_env())
        context = browser.new_context(viewport={"width": 1440, "height": 900}, color_scheme="dark")
        page = context.new_page()
        cdn_requests: list[str] = []
        console_errors: list[str] = []
        page_errors: list[str] = []
        bad_responses: list[str] = []

        page.on(
            "request",
            lambda req: cdn_requests.append(req.url)
            if "cdn.jsdelivr.net" in req.url or "unpkg.com" in req.url
            else None,
        )
        page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: page_errors.append(str(e)))
        page.on(
            "response",
            lambda r: bad_responses.append(f"{r.status} {r.url}") if r.status >= 400 else None,
        )

        try:
            # 1. Pyodide UI on cli-http-task-runner/01-atomic-task-store (zero CDN requests on mount)
            page.goto(
                f"{live_server}/studio/cli-http-task-runner/01-atomic-task-store",
                wait_until="load",
                timeout=20000,
            )
            runtime_pane = page.locator("section[aria-label='Verification Runtime Pane']")
            runtime_pane.wait_for(state="visible", timeout=10000)
            pyodide_tab = runtime_pane.locator("[role='tab']", has_text="Pyodide (pytest)")
            assert pyodide_tab.get_attribute("aria-selected") == "true"
            assert runtime_pane.locator("button", has_text="Run pytest").is_visible()
            assert not cdn_requests, f"Initial Studio load triggered unexpected CDN requests: {cdn_requests}"

            # 2. Real offline PGlite execution on sql-expense-ledger/01-normalized-ledger-schema
            page.goto(
                f"{live_server}/studio/sql-expense-ledger/01-normalized-ledger-schema",
                wait_until="load",
                timeout=20000,
            )
            runtime_pane.wait_for(state="visible", timeout=10000)
            runtime_pane.locator("[role='tab']", has_text="PostgreSQL (PGlite)").click()
            runtime_pane.locator("button", has_text="Run SQL").click()
            # Wait for PGlite query result table & Table Inspector
            runtime_pane.locator("td", has_text="Customer invoice #1042").wait_for(
                state="visible", timeout=20000
            )
            assert runtime_pane.locator("button", has_text="accounts").is_visible()
            assert runtime_pane.locator("button", has_text="entries").is_visible()

            # 3. WebContainers + Local CLI UI on mcp-spec-to-pr-pipeline/01-mcp-repo-server
            page.goto(
                f"{live_server}/studio/mcp-spec-to-pr-pipeline/01-mcp-repo-server",
                wait_until="load",
                timeout=20000,
            )
            runtime_pane.wait_for(state="visible", timeout=10000)
            wc_tab = runtime_pane.locator("[role='tab']", has_text="Node/TS (WebContainers)")
            assert wc_tab.get_attribute("aria-selected") == "true"
            assert runtime_pane.locator("button", has_text="Run Node/TS Tests").is_visible()
            runtime_pane.locator("[role='tab']", has_text="Local CLI").click()
            assert "node --test" in runtime_pane.inner_text()

            # 4. Local CLI rubric & Mark Self-Verified persistence on deterministic-coding-eval/02
            page.goto(
                f"{live_server}/studio/deterministic-coding-eval/02-isolated-subprocess-grader",
                wait_until="load",
                timeout=20000,
            )
            runtime_pane.wait_for(state="visible", timeout=10000)
            cli_tab = runtime_pane.locator("[role='tab']", has_text="Local CLI")
            assert cli_tab.get_attribute("aria-selected") == "true"
            assert "subprocess.run()" in runtime_pane.inner_text()

            # Toggle first rubric item & Mark Self-Verified
            rubric_btn = runtime_pane.locator("ul button[aria-pressed]").first
            rubric_btn.click()
            expect(rubric_btn).to_have_attribute("aria-pressed", "true", timeout=5000)
            runtime_pane.locator("button", has_text="Mark Self-Verified").click()
            expect(
                runtime_pane.locator("button", has_text="Self-Verified (Clear)")
            ).to_have_attribute("aria-pressed", "true", timeout=5000)
            page.locator("[data-testid='studio-status-badge']", has_text="Self-Verified").wait_for(
                state="visible", timeout=5000
            )

            # Verify Local CLI receipt persists across reload
            page.wait_for_timeout(300)
            page.reload(wait_until="load", timeout=20000)
            page.locator("[data-testid='studio-status-badge']", has_text="Self-Verified").wait_for(
                state="visible", timeout=10000
            )

            assert not console_errors
            assert not page_errors
            assert not bad_responses
        finally:
            context.close()
            browser.close()


def test_daily_review_keyboard_shortcuts_ime_guard_and_all_ratings(live_server: str) -> None:
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True, args=["--no-proxy-server"], env=build_clean_env())
        context = browser.new_context(viewport={"width": 1440, "height": 900}, color_scheme="dark")
        page = context.new_page()
        console_errors: list[str] = []
        page_errors: list[str] = []
        bad_responses: list[str] = []
        page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: page_errors.append(str(e)))
        page.on(
            "response",
            lambda r: bad_responses.append(f"{r.status} {r.url}") if r.status >= 400 else None,
        )

        try:
            expected_total_cards = get_expected_quiz_card_count()
            expected_after_four = str(expected_total_cards - 4)

            resp = page.goto(f"{live_server}/review", wait_until="load", timeout=20000)
            assert resp is not None and resp.status == 200
            page.locator("[data-testid='review-total-count']").wait_for(state="visible", timeout=10000)
            assert page.locator("[data-testid='review-total-count']").inner_text().strip() == str(expected_total_cards)
            assert page.locator("[data-testid='review-sync-mode-badge']").inner_text().strip() == "Guest Offline Mode"

            # Verify predicted intervals for a new card (1m, 5m, 10m, 6d)
            assert "1m" in page.locator("[data-testid='review-rate-1']").inner_text()
            assert "5m" in page.locator("[data-testid='review-rate-2']").inner_text()
            assert "10m" in page.locator("[data-testid='review-rate-3']").inner_text()
            assert "6d" in page.locator("[data-testid='review-rate-4']").inner_text()

            # Input/dialog guard: typing '1' or 'Space' inside Command Search must NOT rate or reveal review card
            page.keyboard.press("Control+k")
            dialog = page.locator("[role='dialog']")
            dialog.wait_for(state="visible", timeout=5000)
            search_input = dialog.locator("input[type='search']")
            search_input.fill("13")
            page.keyboard.press("Space")
            assert page.locator("[data-testid='review-reviewed-count']").inner_text().strip() == "0"
            assert page.locator("[data-testid='review-answer-panel']").count() == 0
            page.keyboard.press("Escape")
            dialog.wait_for(state="hidden", timeout=5000)

            # Space toggles Expected Answer / Explanation / Common Misconception
            page.locator("[data-testid='review-question']").click()
            page.keyboard.press("Space")
            answer_panel = page.locator("[data-testid='review-answer-panel']")
            answer_panel.wait_for(state="visible", timeout=5000)
            panel_text = answer_panel.inner_text().lower()
            assert "expected answer" in panel_text
            assert "explanation" in panel_text
            assert "common misconception" in panel_text

            # Rate 4 consecutive cards with keys 1, 2, 3, 4 and verify IndexedDB persistence across reload
            for idx, key in enumerate(("1", "2", "3", "4"), start=1):
                expect(page.locator(f"[data-testid='review-rate-{key}']")).to_be_enabled(timeout=5000)
                page.keyboard.press(key)
                expect(page.locator("[data-testid='review-reviewed-count']")).to_have_text(
                    str(idx), timeout=5000
                )

            expect(page.locator("[data-testid='review-new-count']")).to_have_text(expected_after_four, timeout=5000)
            page.wait_for_timeout(300)
            page.reload(wait_until="load", timeout=20000)
            expect(page.locator("[data-testid='review-reviewed-count']")).to_have_text("4", timeout=10000)
            expect(page.locator("[data-testid='review-new-count']")).to_have_text(expected_after_four, timeout=5000)

            assert not console_errors
            assert not page_errors
            assert not bad_responses
        finally:
            context.close()
            browser.close()


def test_studio_discussion_tab_qa_showcase_gate_and_upvote_toggle(live_server: str) -> None:
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True, args=["--no-proxy-server"], env=build_clean_env())
        context = browser.new_context(viewport={"width": 1440, "height": 900}, color_scheme="light")
        page = context.new_page()
        console_errors: list[str] = []
        page_errors: list[str] = []
        bad_responses: list[str] = []
        page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: page_errors.append(str(e)))
        page.on(
            "response",
            lambda r: bad_responses.append(f"{r.status} {r.url}") if r.status >= 400 else None,
        )

        try:
            page.goto(
                f"{live_server}/studio/cli-http-task-runner/01-atomic-task-store",
                wait_until="load",
                timeout=20000,
            )
            page.locator("#studio-left-tab-discussion").click()
            expect(page.locator("#studio-left-tab-discussion")).to_have_attribute(
                "aria-selected", "true", timeout=5000
            )
            assert page.locator("[data-testid='discussion-storage-badge']").inner_text().strip() == "Offline Local"

            showcase_toggle = page.locator("[data-testid='discussion-showcase-toggle']")
            expect(showcase_toggle).to_have_attribute("aria-expanded", "false", timeout=5000)

            # Publish a Q&A post and toggle upvote ON -> reload -> toggle upvote OFF -> reload
            page.locator("[data-testid='discussion-title-input']").fill("Windows replace lock edge case")
            page.locator("[data-testid='discussion-body-input']").fill("Close file handle before calling os.replace.")
            page.locator("[data-testid='discussion-submit-btn']").click()

            qa_list = page.locator("[data-testid='discussion-qa-list']")
            qa_list.wait_for(state="visible", timeout=5000)
            assert "Windows replace lock edge case" in qa_list.inner_text()

            upvote_btn = qa_list.locator("[data-testid='discussion-upvote-btn']").first
            upvote_btn.click()
            expect(upvote_btn).to_have_attribute("aria-pressed", "true", timeout=5000)
            expect(upvote_btn).to_have_text("1", timeout=5000)

            # Publish a Solution Showcase post (gated until toggle expanded)
            page.locator("[data-testid='discussion-title-input']").fill("My fsync helper")
            page.locator("[data-testid='discussion-body-input']").fill("Flushes and fsyncs sibling temp file.")
            page.locator("[data-testid='discussion-showcase-checkbox']").check()
            page.locator("[data-testid='discussion-submit-btn']").click()
            page.locator("[data-testid='discussion-showcase-list']").wait_for(state="visible", timeout=5000)
            assert "My fsync helper" in page.locator("[data-testid='discussion-showcase-list']").inner_text()

            # Reload and verify persistence + upvote toggle back to 0
            page.wait_for_timeout(300)
            page.reload(wait_until="load", timeout=20000)
            page.locator("#studio-left-tab-discussion").click()
            qa_list.wait_for(state="visible", timeout=5000)
            reloaded_upvote = qa_list.locator("[data-testid='discussion-upvote-btn']").first
            expect(reloaded_upvote).to_have_attribute("aria-pressed", "true", timeout=5000)
            reloaded_upvote.click()
            expect(reloaded_upvote).to_have_attribute("aria-pressed", "false", timeout=5000)
            expect(reloaded_upvote).to_have_text("0", timeout=5000)

            assert not console_errors
            assert not page_errors
            assert not bad_responses
        finally:
            context.close()
            browser.close()


def test_account_sync_dialog_guest_mode_zero_requests_and_export(live_server: str) -> None:
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True, args=["--no-proxy-server"], env=build_clean_env())
        context = browser.new_context(
            viewport={"width": 1440, "height": 900},
            color_scheme="dark",
            accept_downloads=True,
        )
        page = context.new_page()
        api_requests: list[str] = []
        console_errors: list[str] = []
        page_errors: list[str] = []
        bad_responses: list[str] = []
        page.on(
            "request",
            lambda req: api_requests.append(f"{req.method} {req.url}")
            if "/api/" in req.url
            else None,
        )
        page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: page_errors.append(str(e)))
        page.on(
            "response",
            lambda r: bad_responses.append(f"{r.status} {r.url}") if r.status >= 400 else None,
        )

        try:
            page.goto(f"{live_server}/", wait_until="load", timeout=20000)
            trigger = page.locator("[data-testid='account-dialog-trigger']")
            trigger.wait_for(state="visible", timeout=10000)
            trigger.click()

            dialog = page.locator("[data-testid='account-sync-dialog']")
            dialog.wait_for(state="visible", timeout=5000)
            dialog.locator("[data-testid='local-data-summary']").wait_for(state="visible", timeout=5000)
            notice = dialog.locator("[data-testid='no-cloud-api-notice']")
            notice.wait_for(state="visible", timeout=5000)
            assert "Local-First Mode (No Cloud API Configured)" in notice.inner_text()

            with page.expect_download(timeout=5000) as dl_info:
                dialog.locator("[data-testid='export-local-backup-btn']").click()
            dl_path = dl_info.value.path()
            assert dl_path is not None
            backup = json.loads(Path(dl_path).read_text(encoding="utf-8"))
            assert backup.get("schema_version") == 2
            assert "workspaces" in backup
            assert "fsrs_cards" in backup
            assert "local_discussions" in backup

            dialog.locator("button[aria-label='Close account dialog']").click()
            dialog.wait_for(state="hidden", timeout=5000)

            assert not api_requests, f"Guest mode must make zero /api/ requests, saw: {api_requests}"
            assert not console_errors
            assert not page_errors
            assert not bad_responses
        finally:
            context.close()
            browser.close()


def test_admin_graceful_unconfigured_mode_and_robots(live_server: str) -> None:
    status, headers, body = http_get_body(f"{live_server}/api/auth/me")
    assert status == 200
    assert "no-store" in headers.get("cache-control", "").lower()
    assert json.loads(body) == {
        "configured": False,
        "authenticated": False,
        "user": None,
    }

    robots_status, _robots_headers, robots_body = http_get_body(f"{live_server}/robots.txt")
    assert robots_status == 200
    assert "Disallow: /admin" in robots_body

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True, args=["--no-proxy-server"], env=build_clean_env())
        try:
            for idx, (width, height) in enumerate(VIEWPORTS):
                theme = THEMES[idx % len(THEMES)]
                context = browser.new_context(
                    viewport={"width": width, "height": height},
                    color_scheme=theme,
                )
                context.add_init_script(f"window.localStorage.setItem('shipmap-theme', '{theme}');")
                page = context.new_page()
                console_errors: list[str] = []
                page_errors: list[str] = []
                bad_responses: list[str] = []
                page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)
                page.on("pageerror", lambda e: page_errors.append(str(e)))
                page.on(
                    "response",
                    lambda r: bad_responses.append(f"{r.status} {r.url}") if r.status >= 400 else None,
                )
                try:
                    resp = page.goto(f"{live_server}/admin", wait_until="load", timeout=20000)
                    assert resp is not None and resp.status == 200

                    card = page.locator("[data-testid='admin-unconfigured-card']")
                    card.wait_for(state="visible", timeout=10000)
                    card_text = card.inner_text()
                    assert "AUTH0_DOMAIN" in card_text
                    assert "CLOUDFLARE_D1_REST" in card_text
                    assert "Not Configured" in card_text

                    html = page.content()
                    assert "BEGIN PRIVATE KEY" not in html
                    assert "AUTH0_CLIENT_SECRET=" not in html
                    assert "AUTH0_SECRET=" not in html

                    layout = page.evaluate(DOM_CLIPPING_AND_OVERFLOW_JS)
                    assert not layout["overflow"], f"Overflow on /admin at {width}x{height}: {layout}"
                    assert not layout["clipped"], f"Clipped labels on /admin at {width}x{height}: {layout['clipped']}"

                    explorer_link = page.locator("nav[aria-label='Primary navigation'] a[href='/']")
                    assert explorer_link.get_attribute("aria-current") != "page"

                    card.locator("a[href='/']", has_text="Return to Explorer").click()
                    page.wait_for_url(f"{live_server}/", timeout=15000)
                    page.locator(".react-flow__node").first.wait_for(state="visible", timeout=10000)
                    assert explorer_link.get_attribute("aria-current") == "page"

                    assert not console_errors, f"Console errors on /admin ({width}x{height}): {console_errors}"
                    assert not page_errors, f"Page errors on /admin ({width}x{height}): {page_errors}"
                    assert not bad_responses, f"HTTP >= 400 on /admin ({width}x{height}): {bad_responses}"
                finally:
                    context.close()
        finally:
            browser.close()


def test_stage_progression_explorer_and_plain_english_docs(live_server: str) -> None:
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True, args=["--no-proxy-server"], env=build_clean_env())
        try:
            context = browser.new_context(viewport={"width": 1440, "height": 900}, color_scheme="light")
            page = context.new_page()
            try:
                page.goto(f"{live_server}/", wait_until="load", timeout=20000)
                page.locator(".react-flow__node").first.wait_for(state="visible", timeout=10000)

                stage_filter = page.locator("section[aria-label='Stage filter']")
                for label in ("All Stages", "0. First Principles", "1. Beginner", "2. Intermediate", "3. Advanced"):
                    assert stage_filter.locator("button", has_text=label).count() == 1

                track_selector = page.locator("section[aria-label='Track selector']")
                track_selector.locator("button", has_text="Core SDE / SWE").click()
                preview = page.locator("section[aria-label='Live exercise preview']")
                preview.wait_for(state="visible", timeout=5000)
                assert "Dynamic Arrays, Hash Maps, Queues & Big-O Lab" in preview.inner_text()
                assert "start here" in preview.inner_text().lower()

                stage_filter.locator("button", has_text="1. Beginner").click()
                assert "In-Memory Key-Value Cache & TTL Store" in preview.inner_text()

                stage_filter.locator("button", has_text="2. Intermediate").click()
                assert "Rate Limiter & Circuit Breaker Library" in preview.inner_text()

                stage_filter.locator("button", has_text="3. Advanced").click()
                assert "Distributed Lease & Fencing-Token Job Scheduler" in preview.inner_text()

                stage_filter.locator("button", has_text="0. First Principles").click()
                assert "Dynamic Arrays, Hash Maps, Queues & Big-O Lab" in preview.inner_text()
            finally:
                context.close()

            nojs_context = browser.new_context(
                viewport={"width": 1440, "height": 900},
                java_script_enabled=False,
            )
            nojs_page = nojs_context.new_page()
            try:
                resp = nojs_page.goto(f"{live_server}/docs/tracks/01-core-sde", wait_until="load", timeout=20000)
                assert resp is not None and resp.status == 200
                track_text = nojs_page.locator("article.docs-prose").inner_text()
                assert "Stage 0: First Principles" in track_text
                assert "Stage 1: Beginner" in track_text
                assert "Stage 2: Intermediate" in track_text
                assert "Stage 3: Advanced" in track_text

                resp2 = nojs_page.goto(
                    f"{live_server}/docs/concepts/token-bucket-rate-limiting",
                    wait_until="load",
                    timeout=20000,
                )
                assert resp2 is not None and resp2.status == 200
                concept_text = nojs_page.locator("article.docs-prose").inner_text()
                assert "In Plain English (Step-by-Step)" in concept_text
            finally:
                nojs_context.close()
        finally:
            browser.close()
