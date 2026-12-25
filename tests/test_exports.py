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
