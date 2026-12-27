"""Black-box acceptance tests for deterministic Markdown and Obsidian ZIP exports."""

from __future__ import annotations

import hashlib
import re
import subprocess
import sys
import zipfile
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
CONTENT_DIR = REPO_ROOT / "content"
SCRIPTS_DIR = REPO_ROOT / "scripts"
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

from export_content import (  # noqa: E402
    _build_markdown_bundle,
    _build_obsidian_bundle,
    _collect_content,
    _write_deterministic_zip,
    verify_exports,
)

WIKILINK_RE = re.compile(r"\[\[([^\]]+)\]\]")
MD_LINK_RE = re.compile(r"\[[^\]]+\]\(([^)#\s]+)\)")


def _sha256(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def test_export_content_verify_cli_and_locations() -> None:
    res = subprocess.run(
        [sys.executable, str(SCRIPTS_DIR / "export_content.py"), "--verify"],
        cwd=REPO_ROOT,
        capture_output=True,
        text=True,
        check=False,
    )
    assert res.returncode == 0, f"export_content.py --verify failed:\n{res.stdout}\n{res.stderr}"
    assert "Export verification PASSED" in res.stdout

    dist_dir = REPO_ROOT / "dist" / "exports"
    public_dir = REPO_ROOT / "apps" / "web" / "public" / "exports"
    for directory in (dist_dir, public_dir):
        for name in ("shipmap-markdown.zip", "shipmap-obsidian.zip"):
            zp = directory / name
            assert zp.is_file() and zp.stat().st_size > 0, f"Missing or empty {zp}"

    assert _sha256(dist_dir / "shipmap-markdown.zip") == _sha256(public_dir / "shipmap-markdown.zip")
    assert _sha256(dist_dir / "shipmap-obsidian.zip") == _sha256(public_dir / "shipmap-obsidian.zip")


def test_two_consecutive_export_runs_are_byte_identical(tmp_path: Path) -> None:
    run1 = tmp_path / "run1"
    run2 = tmp_path / "run2"

    for out_dir in (run1, run2):
        data = _collect_content(CONTENT_DIR)
        _write_deterministic_zip(out_dir / "shipmap-markdown.zip", _build_markdown_bundle(data))
        _write_deterministic_zip(out_dir / "shipmap-obsidian.zip", _build_obsidian_bundle(data))

    for name in ("shipmap-markdown.zip", "shipmap-obsidian.zip"):
        assert (run1 / name).read_bytes() == (run2 / name).read_bytes(), (
            f"{name} is not byte-identical across consecutive runs"
        )

    ok, errors = verify_exports([run1, run2])
    assert ok, f"verify_exports failed: {errors}"


def test_obsidian_zip_wikilinks_resolve_to_archive_files() -> None:
    obs_zip = REPO_ROOT / "dist" / "exports" / "shipmap-obsidian.zip"
    with zipfile.ZipFile(obs_zip, "r") as zf:
        names = set(zf.namelist())
        assert "README.md" in names
        assert "LICENSE" in names
        assert "sources/bibliography.md" in names

        wikilinks_checked = 0
        for name in sorted(names):
            if not name.endswith(".md"):
                continue
            text = zf.read(name).decode("utf-8")
            # Every exported Obsidian markdown note carries YAML frontmatter
            assert text.startswith("---\n"), f"Obsidian note {name} missing YAML frontmatter"

            stripped = re.sub(r"```[\s\S]*?```", "", text)
            stripped = re.sub(r"`[^`\n]+`", "", stripped)
            for match in WIKILINK_RE.finditer(stripped):
                wikilinks_checked += 1
                target = match.group(1).split("|", 1)[0].split("#", 1)[0].strip()
                expected = target if target.endswith(".md") else f"{target}.md"
                assert expected in names, (
                    f"Broken wikilink [[{match.group(1)}]] in {name}: {expected} not in archive"
                )

        assert wikilinks_checked > 50, f"Expected rich wikilink graph, found {wikilinks_checked}"


def test_markdown_zip_uses_standard_relative_links_resolving_inside_archive() -> None:
    md_zip = REPO_ROOT / "dist" / "exports" / "shipmap-markdown.zip"
    with zipfile.ZipFile(md_zip, "r") as zf:
        names = set(zf.namelist())
        assert "README.md" in names
        assert "LICENSE" in names
        assert "sources/bibliography.md" in names

        relative_links_checked = 0
        for name in sorted(names):
            if not name.endswith(".md"):
                continue
            text = zf.read(name).decode("utf-8")
            stripped = re.sub(r"```[\s\S]*?```", "", text)
            stripped = re.sub(r"`[^`\n]+`", "", stripped)

            # Standard Markdown export should not leak Obsidian wikilinks
            assert not WIKILINK_RE.search(stripped), f"Unexpected wikilink in Markdown export {name}"

            parent = Path(name).parent
            for match in MD_LINK_RE.finditer(stripped):
                href = match.group(1)
                if href.startswith(("http://", "https://", "mailto:")):
                    continue
                relative_links_checked += 1
                resolved = (parent / href).as_posix()
                # Normalize '..' segments
                parts: list[str] = []
                for part in resolved.split("/"):
                    if part in ("", "."):
                        continue
                    if part == "..":
                        assert parts, f"Link {href} in {name} escapes archive root"
                        parts.pop()
                    else:
                        parts.append(part)
                norm = "/".join(parts)
                assert norm in names, (
                    f"Broken relative Markdown link ({href} -> {norm}) in {name}"
                )

        assert relative_links_checked > 50


def test_batch_c_stage_groupings_and_plain_english_in_both_bundles(tmp_path: Path) -> None:
    """Verify Batch C Stage groupings, Stage badges, and Plain English sections in MD & Obsidian ZIPs."""
    sample_data = {
        "license": "Creative Commons Attribution 4.0 (CC BY 4.0)\n",
        "sources": {
            "ddia-kleppmann": {
                "id": "ddia-kleppmann",
                "type": "book",
                "title": "Designing Data-Intensive Applications",
                "authors": ["Martin Kleppmann"],
                "year": 2017,
                "isbn": "978-1449373320",
                "publisher": "O'Reilly Media",
                "url": "https://dataintensive.net/",
            }
        },
        "concepts": {
            "ttl-expiration": {
                "id": "ttl-expiration",
                "title": "TTL Expiration",
                "license": "CC-BY-4.0",
                "definition": "Time-to-live expiration evicts cached entries after a fixed duration.",
                "layman_steps": [
                    {
                        "title": "Stamp an expiry time",
                        "explanation": "Attach a future deadline whenever you store a key.",
                        "analogy": "Like writing a best-before date on a milk carton.",
                    },
                    {
                        "title": "Check the clock on read",
                        "explanation": "Compare current monotonic time against the saved deadline.",
                    },
                    {
                        "title": "Treat expired items as misses",
                        "explanation": "Delete stale entries lazily and return a cache miss.",
                    },
                ],
                "tags": ["caching"],
                "sources": [{"source_id": "ddia-kleppmann", "section": "Chapter 1"}],
                "quiz": [
                    {
                        "id": "ttl-q1",
                        "question": "Why use monotonic time instead of wall clock time for TTL?",
                        "expected_answer": "Monotonic clocks never jump backward during NTP adjustments.",
                        "explanation": "Wall clocks can jump and keep stale keys alive or expire early.",
                        "common_misconception": "System time.time() is always strictly increasing.",
                    },
                    {
                        "id": "ttl-q2",
                        "question": "What does lazy expiration do on read?",
                        "expected_answer": "It checks the expiry timestamp on get and deletes expired keys.",
                        "explanation": "Lazy cleanup avoids background threads when keys are idle.",
                        "common_misconception": "Expired keys require an active polling thread.",
                    },
                    {
                        "id": "ttl-q3",
                        "question": "Why combine lazy cleanup with periodic sweeps?",
                        "expected_answer": "Unread expired keys still consume memory until swept.",
                        "explanation": "Periodic eviction frees space from keys that are never read again.",
                        "common_misconception": "Lazy expiration frees memory even for unread keys.",
                    },
                ],
            }
        },
        "tracks": {
            "01-core-sde": {
                "id": "01-core-sde",
                "number": "01",
                "title": "Core Systems & Backend Engineering",
                "tagline": "Build resilient caching and rate-limiting libraries.",
                "status": "active",
                "core_focus": ["Caching"],
                "primary_stack": ["Python"],
                "builds_on_tracks": [],
                "projects": ["kv-ttl-cache-store", "rate-limiter-circuit-breaker"],
                "planned_projects": [],
                "license": "CC-BY-4.0",
            }
        },
        "projects": {
            "kv-ttl-cache-store": {
                "id": "kv-ttl-cache-store",
                "track_id": "01-core-sde",
                "title": "In-Memory Key-Value Cache & TTL Store",
                "difficulty": "foundation",
                "stage": "beginner",
                "estimated_hours": 3,
                "runtime_tier": "wasm",
                "stack": ["Python"],
                "builds_on": [],
                "plain_english_summary": "A fast in-memory shelf that automatically forgets old answers after a timer runs out.",
                "overview_md": "# Overview\n\nBuild a TTL cache.",
                "first_pass": "Implement get, set, and monotonic expiry.",
                "final_capstone": "Add LRU bounds and JSON snapshot flush.",
                "read_and_investigate": [
                    {
                        "repo": "tkem/cachetools",
                        "url": "https://github.com/tkem/cachetools",
                        "target_paths": ["src/cachetools/__init__.py"],
                        "focus_question": "How does cachetools track TTL entries?",
                    }
                ],
                "exercises": ["01-ttl-expiry"],
                "license": "CC-BY-4.0",
                "loaded_exercises": [
                    {
                        "id": "kv-ttl-cache-store/01-ttl-expiry",
                        "slug": "01-ttl-expiry",
                        "title": "TTL Expiry Store",
                        "order": 1,
                        "stage": "beginner",
                        "estimated_minutes": 30,
                        "runtime_tier": "wasm",
                        "concepts": ["ttl-expiration"],
                        "layman_steps": [
                            {
                                "title": "Store value and deadline together",
                                "explanation": "Save both the payload and when it expires in a dictionary.",
                                "analogy": "Like putting a sticky note with a pickup time on a locker.",
                            },
                            {
                                "title": "Check deadline before returning",
                                "explanation": "Verify the current clock has not passed the stored deadline.",
                            },
                            {
                                "title": "Remove stale entries cleanly",
                                "explanation": "Drop expired entries so memory stays accurate.",
                            },
                        ],
                        "try_first": ["Inspect clock injection first."],
                        "scope_guardrails": ["Do not use threading."],
                        "verification_spec": {
                            "mode": "unit_tests",
                            "command": "pytest tests/ -v",
                            "rubric": ["Expired keys return None."],
                        },
                        "prompt_md": "# Prompt\n\nImplement TTL cache.",
                        "license": "CC-BY-4.0",
                    }
                ],
            },
            "rate-limiter-circuit-breaker": {
                "id": "rate-limiter-circuit-breaker",
                "track_id": "01-core-sde",
                "title": "Rate Limiter & Circuit Breaker",
                "difficulty": "intermediate",
                "stage": "intermediate",
                "estimated_hours": 6,
                "runtime_tier": "wasm",
                "stack": ["Python"],
                "builds_on": ["kv-ttl-cache-store"],
                "plain_english_summary": "Traffic guards that keep a busy API from collapsing under sudden spikes.",
                "overview_md": "# Overview\n\nBuild rate limiters.",
                "first_pass": "Implement token bucket.",
                "final_capstone": "Add adaptive circuit breaker.",
                "read_and_investigate": [
                    {
                        "repo": "tkem/cachetools",
                        "url": "https://github.com/tkem/cachetools",
                        "target_paths": ["src/cachetools/__init__.py"],
                        "focus_question": "How are counters bounded?",
                    }
                ],
                "exercises": [],
                "license": "CC-BY-4.0",
                "loaded_exercises": [],
            },
        },
    }

    md_files = _build_markdown_bundle(sample_data)
    obs_files = _build_obsidian_bundle(sample_data)
    _write_deterministic_zip(tmp_path / "shipmap-markdown.zip", md_files)
    _write_deterministic_zip(tmp_path / "shipmap-obsidian.zip", obs_files)

    ok, errors = verify_exports([tmp_path])
    assert ok, f"verify_exports failed on Batch C sample: {errors}"

    # Verify Markdown bundle contents
    track_md = md_files["tracks/01-core-sde.md"].decode("utf-8")
    assert "## Stage 1: Beginner" in track_md
    assert "## Stage 2: Intermediate" in track_md
    assert "## Stage 3: Advanced" not in track_md
    assert "`[Stage: Beginner]`" in track_md
    assert "`[Stage: Intermediate]`" in track_md

    proj_md = md_files["projects/kv-ttl-cache-store/README.md"].decode("utf-8")
    assert "**Stage:** `beginner`" in proj_md
    assert "## In Plain English" in proj_md
    assert "automatically forgets old answers" in proj_md
    assert "[beginner]" in proj_md

    ex_md = md_files["projects/kv-ttl-cache-store/exercises/01-ttl-expiry.md"].decode("utf-8")
    assert "**Stage:** `beginner`" in ex_md
    assert "## In Plain English (Step-by-Step)" in ex_md
    assert "1. **Store value and deadline together**" in ex_md
    assert "*Analogy:* Like putting a sticky note with a pickup time on a locker." in ex_md

    concept_md = md_files["concepts/ttl-expiration.md"].decode("utf-8")
    assert "## In Plain English (Step-by-Step)" in concept_md
    assert "Like writing a best-before date on a milk carton." in concept_md

    # Verify Obsidian bundle contents
    obs_track = obs_files["tracks/01-core-sde.md"].decode("utf-8")
    assert "## Stage 1: Beginner" in obs_track
    assert "## Stage 2: Intermediate" in obs_track
    assert "## Stage 3: Advanced" not in obs_track
    assert "[[projects/kv-ttl-cache-store|In-Memory Key-Value Cache & TTL Store]]" in obs_track

    obs_proj = obs_files["projects/kv-ttl-cache-store.md"].decode("utf-8")
    assert "stage: beginner" in obs_proj
    assert "## In Plain English" in obs_proj

    obs_ex = obs_files["projects/kv-ttl-cache-store/01-ttl-expiry.md"].decode("utf-8")
    assert "stage: beginner" in obs_ex
    assert "## In Plain English (Step-by-Step)" in obs_ex

    obs_concept = obs_files["concepts/ttl-expiration.md"].decode("utf-8")
    assert "## In Plain English (Step-by-Step)" in obs_concept
