"""Deterministic Markdown and Obsidian ZIP exporter for ShipMap curriculum."""

from __future__ import annotations

import argparse
import io
import re
import sys
import zipfile
from pathlib import Path

import yaml

FIXED_ZIP_DATETIME = (2026, 1, 1, 0, 0, 0)
WIKILINK_RE = re.compile(r"\[\[([^\]]+)\]\]")
STAGE_ORDER = ("beginner", "intermediate", "advanced")
STAGE_HEADINGS = {
    "beginner": "Stage 1: Beginner",
    "intermediate": "Stage 2: Intermediate",
    "advanced": "Stage 3: Advanced",
}
STAGE_LABELS = {
    "beginner": "Beginner",
    "intermediate": "Intermediate",
    "advanced": "Advanced",
}


def _resolve_stage(difficulty: str | None, explicit_stage: object = None) -> str:
    if isinstance(explicit_stage, str) and explicit_stage in STAGE_LABELS:
        return explicit_stage
    if difficulty == "foundation":
        return "beginner"
    if difficulty == "advanced":
        return "advanced"
    return "intermediate"


def _render_layman_steps_lines(steps: object) -> list[str]:
    if not isinstance(steps, list) or not steps:
        return []
    rendered: list[str] = []
    for idx, step in enumerate(steps, start=1):
        if isinstance(step, dict):
            title = str(step.get("title") or "").strip()
            explanation = str(step.get("explanation") or "").strip()
            analogy = str(step.get("analogy") or "").strip()
            if title and explanation:
                rendered.append(f"{idx}. **{title}** — {explanation}")
            elif explanation or title:
                rendered.append(f"{idx}. {title or explanation}")
            if analogy:
                rendered.append(f"   - *Analogy:* {analogy}")
        elif isinstance(step, str) and step.strip():
            rendered.append(f"{idx}. {step.strip()}")
    return rendered


def _load_yaml(path: Path) -> dict:
    with path.open("r", encoding="utf-8") as fh:
        data = yaml.safe_load(fh)
    return data if isinstance(data, dict) else {}


def _frontmatter(meta: dict[str, object]) -> str:
    dumped = yaml.safe_dump(meta, sort_keys=False, allow_unicode=True).strip()
    return f"---\n{dumped}\n---\n\n"


def _write_deterministic_zip(dest: Path, files: dict[str, bytes]) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, mode="w", compression=zipfile.ZIP_DEFLATED) as zf:
        for arc_path in sorted(files):
            info = zipfile.ZipInfo(filename=arc_path, date_time=FIXED_ZIP_DATETIME)
            info.compress_type = zipfile.ZIP_DEFLATED
            info.external_attr = 0o644 << 16
            zf.writestr(info, files[arc_path])
    dest.write_bytes(buf.getvalue())


def _collect_content(content_dir: Path) -> dict:
    sources_data = _load_yaml(content_dir / "sources" / "books.yaml")
    sources = {s["id"]: s for s in sources_data.get("sources", [])}

    concepts: dict[str, dict] = {}
    for p in sorted((content_dir / "concepts").glob("*.yaml")):
        c = _load_yaml(p)
        concepts[c["id"]] = c

    tracks: dict[str, dict] = {}
    for p in sorted((content_dir / "tracks").glob("*.yaml")):
        t = _load_yaml(p)
        tracks[t["id"]] = t

    projects: dict[str, dict] = {}
    for p_dir in sorted(d for d in (content_dir / "projects").iterdir() if d.is_dir()):
        proj = _load_yaml(p_dir / "project.yaml")
        proj["overview_md"] = (p_dir / "overview.md").read_text(encoding="utf-8").strip()
        exercises: list[dict] = []
        for ex_slug in proj.get("exercises", []):
            ex_dir = p_dir / "exercises" / ex_slug
            ex = _load_yaml(ex_dir / "exercise.yaml")
            ex["prompt_md"] = (ex_dir / "prompt.md").read_text(encoding="utf-8").strip()
            exercises.append(ex)
        proj["loaded_exercises"] = exercises
        projects[proj["id"]] = proj

    license_text = (content_dir / "LICENSE").read_text(encoding="utf-8")
    return {
        "license": license_text,
        "sources": sources,
        "concepts": concepts,
        "tracks": tracks,
        "projects": projects,
    }


def _build_markdown_bundle(data: dict) -> dict[str, bytes]:
    files: dict[str, bytes] = {}
    files["LICENSE"] = data["license"].encode("utf-8")

    # Root README
    readme_lines = [
        "# ShipMap Curriculum (Markdown Export)",
        "",
        "Open-source, project-driven engineering roadmap (CC BY 4.0).",
        "",
        "## Tracks",
        "",
    ]
    for tid in sorted(data["tracks"], key=lambda k: data["tracks"][k]["number"]):
        t = data["tracks"][tid]
        readme_lines.append(
            f"- [{t['number']} — {t['title']}](tracks/{t['id']}.md) (`{t['status']}`): {t['tagline']}"
        )
    readme_lines.extend(["", "## Sources", "", "- [Authoritative Sources Bibliography](sources/bibliography.md)", ""])
    files["README.md"] = "\n".join(readme_lines).encode("utf-8")

    # Bibliography
    bib_lines = ["# Authoritative Human Sources", "", "All ShipMap citations point to human-authored books, RFCs, official docs, papers, and production codebases.", ""]
    for sid in sorted(data["sources"]):
        s = data["sources"][sid]
        authors = ", ".join(s["authors"])
        isbn_part = f" | ISBN: `{s['isbn']}`" if s.get("isbn") else ""
        pub_part = f" | {s['publisher']}" if s.get("publisher") else ""
        bib_lines.append(f"## {s['title']} (`{s['id']}`)")
        bib_lines.append("")
        bib_lines.append(f"- **Type:** {s['type']} ({s['year']}){pub_part}{isbn_part}")
        bib_lines.append(f"- **Authors:** {authors}")
        bib_lines.append(f"- **URL:** {s['url']}")
        bib_lines.append("")
    files["sources/bibliography.md"] = "\n".join(bib_lines).encode("utf-8")

    # Concepts
    for cid in sorted(data["concepts"]):
        c = data["concepts"][cid]
        lines = [
            f"# {c['title']}",
            "",
            c["definition"].strip(),
            "",
            f"**Tags:** {', '.join(f'`{t}`' for t in c['tags'])}",
            "",
        ]
        layman_lines = _render_layman_steps_lines(c.get("layman_steps"))
        if layman_lines:
            lines.extend([
                "## In Plain English (Step-by-Step)",
                "",
                *layman_lines,
                "",
            ])
        lines.extend([
            "## Vetted Human Sources",
            "",
        ])
        for ref in c["sources"]:
            src = data["sources"][ref["source_id"]]
            lines.append(f"- **{src['title']}** — {ref['section']} ([bibliography](../sources/bibliography.md))")
        lines.extend(["", "## Diagnostic Quiz", ""])
        for idx, q in enumerate(c["quiz"], start=1):
            lines.extend([
                f"### {idx}. {q['question']}",
                "",
                f"- **Expected Answer:** {q['expected_answer']}",
                f"- **Explanation:** {q['explanation']}",
                f"- **Common Misconception:** {q['common_misconception']}",
                "",
            ])
        files[f"concepts/{cid}.md"] = "\n".join(lines).encode("utf-8")

    # Tracks
    for tid in sorted(data["tracks"]):
        t = data["tracks"][tid]
        lines = [
            f"# Track {t['number']}: {t['title']}",
            "",
            t["tagline"],
            "",
            f"- **Status:** `{t['status']}`",
            f"- **Core Focus:** {', '.join(t['core_focus'])}",
            f"- **Primary Stack:** {', '.join(t['primary_stack'])}",
            "",
        ]
        if t.get("builds_on_tracks"):
            deps = ", ".join(f"[{data['tracks'][d]['title']}]({d}.md)" for d in t["builds_on_tracks"])
            lines.append(f"- **Builds On Tracks:** {deps}")
            lines.append("")
        if t["status"] == "active":
            grouped: dict[str, list[dict]] = {s: [] for s in STAGE_ORDER}
            for pid in t["projects"]:
                proj = data["projects"][pid]
                proj_stage = _resolve_stage(proj.get("difficulty"), proj.get("stage"))
                grouped[proj_stage].append(proj)
            for stage_key in STAGE_ORDER:
                stage_projects = grouped[stage_key]
                if not stage_projects:
                    continue
                lines.extend([f"## {STAGE_HEADINGS[stage_key]}", ""])
                for proj in stage_projects:
                    lines.append(
                        f"- [{proj['title']}](../projects/{proj['id']}/README.md) `[Stage: {STAGE_LABELS[stage_key]}]` — {proj['difficulty']}, {proj['estimated_hours']}h, `{proj['runtime_tier']}`"
                    )
                lines.append("")
        else:
            lines.extend(["## Planned Projects", ""])
            for pp in t.get("planned_projects", []):
                lines.append(f"- **{pp['title']}** (`{pp['runtime_tier']}`): {pp['summary']}")
            lines.append("")
        files[f"tracks/{tid}.md"] = "\n".join(lines).encode("utf-8")

    # Projects & Exercises
    for pid in sorted(data["projects"]):
        p = data["projects"][pid]
        tr = data["tracks"][p["track_id"]]
        p_stage = _resolve_stage(p.get("difficulty"), p.get("stage"))
        plain_summary = str(p.get("plain_english_summary") or "").strip()
        lines = [
            f"# {p['title']}",
            "",
            f"- **Track:** [{tr['number']} — {tr['title']}](../../tracks/{tr['id']}.md)",
            f"- **Stage:** `{p_stage}` | **Difficulty:** `{p['difficulty']}` | **Estimated Hours:** {p['estimated_hours']}h | **Runtime Tier:** `{p['runtime_tier']}`",
            f"- **Stack:** {', '.join(p['stack'])}",
        ]
        if p.get("builds_on"):
            deps = ", ".join(f"[{data['projects'][d]['title']}](../{d}/README.md)" for d in p["builds_on"])
            lines.append(f"- **Builds On:** {deps}")
        if plain_summary:
            lines.extend([
                "",
                "## In Plain English",
                "",
                plain_summary,
            ])
        lines.extend([
            "",
            p["overview_md"],
            "",
            "## First Pass",
            "",
            p["first_pass"],
            "",
            "## Exercise Sequence",
            "",
        ])
        for ex in p["loaded_exercises"]:
            ex_stage = _resolve_stage(p.get("difficulty"), ex.get("stage") or p_stage)
            lines.append(
                f"{ex['order']}. [{ex['title']}](exercises/{ex['slug']}.md) [{ex_stage}] ({ex['estimated_minutes']}m)"
            )
        lines.extend([
            "",
            "## Final Capstone",
            "",
            p["final_capstone"],
            "",
            "## Read & Investigate",
            "",
        ])
        for ri in p["read_and_investigate"]:
            lines.append(f"- **{ri['repo']}** ({ri['url']})")
            lines.append(f"  - Paths: {', '.join(f'`{tp}`' for tp in ri['target_paths'])}")
            lines.append(f"  - Focus Question: {ri['focus_question']}")
        lines.append("")
        files[f"projects/{pid}/README.md"] = "\n".join(lines).encode("utf-8")

        for ex in p["loaded_exercises"]:
            ex_stage = _resolve_stage(p.get("difficulty"), ex.get("stage") or p_stage)
            ex_layman = _render_layman_steps_lines(ex.get("layman_steps"))
            ex_lines = [
                f"# {ex['order']}. {ex['title']}",
                "",
                f"- **Project:** [{p['title']}](../README.md)",
                f"- **Stage:** `{ex_stage}` | **Exercise ID:** `{ex['id']}` | **Estimated Minutes:** {ex['estimated_minutes']}m | **Runtime:** `{ex['runtime_tier']}`",
                "",
            ]
            if ex_layman:
                ex_lines.extend([
                    "## In Plain English (Step-by-Step)",
                    "",
                    *ex_layman,
                    "",
                ])
            ex_lines.extend([
                ex["prompt_md"],
                "",
                "## Try First",
                "",
                *[f"- {tf}" for tf in ex["try_first"]],
                "",
                "## Explicit Scope Guardrails",
                "",
                *[f"- {sg}" for sg in ex["scope_guardrails"]],
                "",
                "## Concepts",
                "",
                *[f"- [{data['concepts'][cid]['title']}](../../../concepts/{cid}.md)" for cid in ex["concepts"]],
                "",
                "## Verification Spec",
                "",
                f"- **Mode:** `{ex['verification_spec']['mode']}`",
                f"- **Command:** `{ex['verification_spec']['command']}`",
                *[f"- {r}" for r in ex["verification_spec"]["rubric"]],
                "",
            ])
            files[f"projects/{pid}/exercises/{ex['slug']}.md"] = "\n".join(ex_lines).encode("utf-8")

    return files


def _build_obsidian_bundle(data: dict) -> dict[str, bytes]:
    files: dict[str, bytes] = {}
    files["LICENSE"] = data["license"].encode("utf-8")

    # Root README
    readme_lines = [
        _frontmatter({"title": "ShipMap Obsidian Vault", "license": "CC-BY-4.0", "type": "index"}).rstrip(),
        "",
        "# ShipMap Curriculum (Obsidian Vault)",
        "",
        "Open-source, project-driven engineering roadmap (CC BY 4.0) with Obsidian wikilinks.",
        "",
        "## Tracks",
        "",
    ]
    for tid in sorted(data["tracks"], key=lambda k: data["tracks"][k]["number"]):
        t = data["tracks"][tid]
        readme_lines.append(
            f"- [[tracks/{t['id']}|{t['number']} — {t['title']}]] (`{t['status']}`): {t['tagline']}"
        )
    readme_lines.extend(["", "## Sources", "", "- [[sources/bibliography|Authoritative Human Sources]]", ""])
    files["README.md"] = "\n".join(readme_lines).encode("utf-8")

    # Bibliography
    bib_lines = [
        _frontmatter({"title": "Authoritative Human Sources", "license": "CC-BY-4.0", "type": "bibliography"}).rstrip(),
        "",
        "# Authoritative Human Sources",
        "",
    ]
    for sid in sorted(data["sources"]):
        s = data["sources"][sid]
        authors = ", ".join(s["authors"])
        isbn_part = f" | ISBN: `{s['isbn']}`" if s.get("isbn") else ""
        pub_part = f" | {s['publisher']}" if s.get("publisher") else ""
        bib_lines.extend([
            f"## {s['id']}",
            "",
            f"**{s['title']}**",
            f"- **Type:** {s['type']} ({s['year']}){pub_part}{isbn_part}",
            f"- **Authors:** {authors}",
            f"- **URL:** {s['url']}",
            "",
        ])
    files["sources/bibliography.md"] = "\n".join(bib_lines).encode("utf-8")

    # Backlink index: concept -> exercises
    concept_exercises: dict[str, list[dict]] = {cid: [] for cid in data["concepts"]}
    for pid in sorted(data["projects"]):
        p = data["projects"][pid]
        for ex in p["loaded_exercises"]:
            for cid in ex["concepts"]:
                concept_exercises[cid].append({"project": p, "exercise": ex})

    # Concepts
    for cid in sorted(data["concepts"]):
        c = data["concepts"][cid]
        fm = _frontmatter({
            "id": c["id"],
            "title": c["title"],
            "type": "concept",
            "tags": c["tags"],
            "license": c["license"],
        }).rstrip()
        lines = [
            fm,
            "",
            f"# {c['title']}",
            "",
            c["definition"].strip(),
            "",
        ]
        layman_lines = _render_layman_steps_lines(c.get("layman_steps"))
        if layman_lines:
            lines.extend([
                "## In Plain English (Step-by-Step)",
                "",
                *layman_lines,
                "",
            ])
        lines.extend([
            "## Vetted Human Sources",
            "",
        ])
        for ref in c["sources"]:
            src = data["sources"][ref["source_id"]]
            lines.append(
                f"- [[sources/bibliography#{src['id']}|{src['title']}]] — {ref['section']}"
            )
        if concept_exercises[cid]:
            lines.extend(["", "## Practiced In", ""])
            for item in concept_exercises[cid]:
                p = item["project"]
                ex = item["exercise"]
                lines.append(
                    f"- [[projects/{p['id']}/{ex['slug']}|{p['title']} / {ex['title']}]]"
                )
        lines.extend(["", "## Diagnostic Quiz", ""])
        for idx, q in enumerate(c["quiz"], start=1):
            lines.extend([
                f"### {idx}. {q['question']}",
                "",
                f"- **Expected Answer:** {q['expected_answer']}",
                f"- **Explanation:** {q['explanation']}",
                f"- **Common Misconception:** {q['common_misconception']}",
                "",
            ])
        files[f"concepts/{cid}.md"] = "\n".join(lines).encode("utf-8")

    # Tracks
    for tid in sorted(data["tracks"]):
        t = data["tracks"][tid]
        fm = _frontmatter({
            "id": t["id"],
            "number": t["number"],
            "title": t["title"],
            "type": "track",
            "status": t["status"],
            "license": t["license"],
        }).rstrip()
        lines = [
            fm,
            "",
            f"# Track {t['number']}: {t['title']}",
            "",
            t["tagline"],
            "",
            f"- **Core Focus:** {', '.join(t['core_focus'])}",
            f"- **Primary Stack:** {', '.join(t['primary_stack'])}",
            "",
        ]
        if t.get("builds_on_tracks"):
            deps = ", ".join(f"[[tracks/{d}|{data['tracks'][d]['title']}]]" for d in t["builds_on_tracks"])
            lines.extend([f"- **Builds On Tracks:** {deps}", ""])
        if t["status"] == "active":
            grouped: dict[str, list[dict]] = {s: [] for s in STAGE_ORDER}
            for pid in t["projects"]:
                proj = data["projects"][pid]
                proj_stage = _resolve_stage(proj.get("difficulty"), proj.get("stage"))
                grouped[proj_stage].append(proj)
            for stage_key in STAGE_ORDER:
                stage_projects = grouped[stage_key]
                if not stage_projects:
                    continue
                lines.extend([f"## {STAGE_HEADINGS[stage_key]}", ""])
                for proj in stage_projects:
                    lines.append(
                        f"- [[projects/{proj['id']}|{proj['title']}]] `[Stage: {STAGE_LABELS[stage_key]}]` — {proj['difficulty']}, {proj['estimated_hours']}h"
                    )
                lines.append("")
        else:
            lines.extend(["## Planned Projects", ""])
            for pp in t.get("planned_projects", []):
                lines.append(f"- **{pp['title']}** (`{pp['runtime_tier']}`): {pp['summary']}")
            lines.append("")
        files[f"tracks/{tid}.md"] = "\n".join(lines).encode("utf-8")

    # Projects & Exercises
    for pid in sorted(data["projects"]):
        p = data["projects"][pid]
        tr = data["tracks"][p["track_id"]]
        p_stage = _resolve_stage(p.get("difficulty"), p.get("stage"))
        plain_summary = str(p.get("plain_english_summary") or "").strip()
        fm = _frontmatter({
            "id": p["id"],
            "track_id": p["track_id"],
            "title": p["title"],
            "type": "project",
            "difficulty": p["difficulty"],
            "stage": p_stage,
            "estimated_hours": p["estimated_hours"],
            "runtime_tier": p["runtime_tier"],
            "license": p["license"],
        }).rstrip()
        lines = [
            fm,
            "",
            f"# {p['title']}",
            "",
            f"- **Track:** [[tracks/{tr['id']}|{tr['number']} — {tr['title']}]]",
            f"- **Stage:** `{p_stage}`",
            f"- **Stack:** {', '.join(p['stack'])}",
        ]
        if p.get("builds_on"):
            deps = ", ".join(f"[[projects/{d}|{data['projects'][d]['title']}]]" for d in p["builds_on"])
            lines.append(f"- **Builds On:** {deps}")
        if plain_summary:
            lines.extend([
                "",
                "## In Plain English",
                "",
                plain_summary,
            ])
        lines.extend([
            "",
            p["overview_md"],
            "",
            "## First Pass",
            "",
            p["first_pass"],
            "",
            "## Exercise Sequence",
            "",
        ])
        for ex in p["loaded_exercises"]:
            ex_stage = _resolve_stage(p.get("difficulty"), ex.get("stage") or p_stage)
            lines.append(
                f"{ex['order']}. [[projects/{pid}/{ex['slug']}|{ex['title']}]] [{ex_stage}] ({ex['estimated_minutes']}m)"
            )
        lines.extend([
            "",
            "## Final Capstone",
            "",
            p["final_capstone"],
            "",
            "## Read & Investigate",
            "",
        ])
        for ri in p["read_and_investigate"]:
            lines.append(f"- **{ri['repo']}** ({ri['url']})")
            lines.append(f"  - Paths: {', '.join(f'`{tp}`' for tp in ri['target_paths'])}")
            lines.append(f"  - Focus Question: {ri['focus_question']}")
        lines.append("")
        files[f"projects/{pid}.md"] = "\n".join(lines).encode("utf-8")

        for ex in p["loaded_exercises"]:
            ex_stage = _resolve_stage(p.get("difficulty"), ex.get("stage") or p_stage)
            ex_layman = _render_layman_steps_lines(ex.get("layman_steps"))
            ex_fm = _frontmatter({
                "id": ex["id"],
                "slug": ex["slug"],
                "project_id": pid,
                "order": ex["order"],
                "stage": ex_stage,
                "type": "exercise",
                "runtime_tier": ex["runtime_tier"],
                "license": ex["license"],
            }).rstrip()
            ex_lines = [
                ex_fm,
                "",
                f"# {ex['order']}. {ex['title']}",
                "",
                f"- **Project:** [[projects/{pid}|{p['title']}]]",
                f"- **Track:** [[tracks/{tr['id']}|{tr['title']}]]",
                f"- **Stage:** `{ex_stage}`",
                "",
            ]
            if ex_layman:
                ex_lines.extend([
                    "## In Plain English (Step-by-Step)",
                    "",
                    *ex_layman,
                    "",
                ])
            ex_lines.extend([
                ex["prompt_md"],
                "",
                "## Try First",
                "",
                *[f"- {tf}" for tf in ex["try_first"]],
                "",
                "## Explicit Scope Guardrails",
                "",
                *[f"- {sg}" for sg in ex["scope_guardrails"]],
                "",
                "## Concepts",
                "",
                *[f"- [[concepts/{cid}|{data['concepts'][cid]['title']}]]" for cid in ex["concepts"]],
                "",
                "## Verification Spec",
                "",
                f"- **Mode:** `{ex['verification_spec']['mode']}`",
                f"- **Command:** `{ex['verification_spec']['command']}`",
                *[f"- {r}" for r in ex["verification_spec"]["rubric"]],
                "",
            ])
            files[f"projects/{pid}/{ex['slug']}.md"] = "\n".join(ex_lines).encode("utf-8")

    return files


def verify_exports(output_dirs: list[Path]) -> tuple[bool, list[str]]:
    errors: list[str] = []
    required_zips = ("shipmap-markdown.zip", "shipmap-obsidian.zip")

    for out_dir in output_dirs:
        for zip_name in required_zips:
            zp = out_dir / zip_name
            if not zp.is_file() or zp.stat().st_size == 0:
                errors.append(f"Missing or empty archive: {zp}")

    if errors:
        return False, errors

    # Verify byte-identical determinism across output directories
    if len(output_dirs) > 1:
        base_dir = output_dirs[0]
        for zip_name in required_zips:
            base_bytes = (base_dir / zip_name).read_bytes()
            for other_dir in output_dirs[1:]:
                if (other_dir / zip_name).read_bytes() != base_bytes:
                    errors.append(
                        f"Archive {zip_name} differs between {base_dir} and {other_dir}"
                    )

    # Verify Markdown ZIP
    md_zip = output_dirs[0] / "shipmap-markdown.zip"
    with zipfile.ZipFile(md_zip, "r") as zf:
        names = set(zf.namelist())
        for req in ("README.md", "LICENSE", "sources/bibliography.md"):
            if req not in names:
                errors.append(f"{md_zip} missing required file '{req}'")
        for name in names:
            if not zf.read(name):
                errors.append(f"{md_zip} contains empty entry '{name}'")

    # Verify Obsidian ZIP & wikilink integrity
    obs_zip = output_dirs[0] / "shipmap-obsidian.zip"
    with zipfile.ZipFile(obs_zip, "r") as zf:
        names = set(zf.namelist())
        for req in ("README.md", "LICENSE", "sources/bibliography.md"):
            if req not in names:
                errors.append(f"{obs_zip} missing required file '{req}'")

        wikilink_count = 0
        headings_by_file: dict[str, set[str]] = {}
        for name in names:
            raw = zf.read(name)
            if not raw:
                errors.append(f"{obs_zip} contains empty entry '{name}'")
                continue
            if name.endswith(".md"):
                text = raw.decode("utf-8")
                headings_by_file[name] = {
                    line.lstrip("#").strip()
                    for line in text.splitlines()
                    if line.startswith("#")
                }

        for name in sorted(names):
            if not name.endswith(".md"):
                continue
            text = zf.read(name).decode("utf-8")
            # Strip fenced code blocks and inline code spans (Obsidian does not link inside code)
            cleaned = re.sub(r"```[\s\S]*?```", "", text)
            cleaned = re.sub(r"`[^`\n]+`", "", cleaned)
            for match in WIKILINK_RE.finditer(cleaned):
                wikilink_count += 1
                inner = match.group(1)
                target_part = inner.split("|", 1)[0].strip()
                if "#" in target_part:
                    file_part, anchor = target_part.split("#", 1)
                else:
                    file_part, anchor = target_part, ""
                expected_md = file_part if file_part.endswith(".md") else f"{file_part}.md"
                if expected_md not in names:
                    errors.append(
                        f"Broken wikilink [[{inner}]] in {obs_zip}:{name} -> missing '{expected_md}'"
                    )
                elif anchor and anchor not in headings_by_file.get(expected_md, set()):
                    errors.append(
                        f"Broken wikilink anchor [[{inner}]] in {obs_zip}:{name} -> missing heading '# {anchor}' in '{expected_md}'"
                    )

        if wikilink_count == 0:
            errors.append(f"{obs_zip} contains zero [[...]] wikilinks")

    return len(errors) == 0, errors


def main() -> int:
    repo_root = Path(__file__).resolve().parent.parent
    parser = argparse.ArgumentParser(description="Build and verify ShipMap ZIP exports.")
    parser.add_argument(
        "--content-dir",
        type=Path,
        default=repo_root / "content",
        help="Path to content/ directory",
    )
    parser.add_argument(
        "--verify",
        action="store_true",
        help="Verify generated ZIP exports (non-empty, wikilinks valid, deterministic)",
    )
    parser.add_argument(
        "--verify-only",
        action="store_true",
        help="Verify existing ZIP exports without regenerating",
    )
    args = parser.parse_args()

    output_dirs = [
        repo_root / "dist" / "exports",
        repo_root / "apps" / "web" / "public" / "exports",
    ]

    if not args.verify_only:
        data = _collect_content(args.content_dir.resolve())
        md_files = _build_markdown_bundle(data)
        obs_files = _build_obsidian_bundle(data)
        for out_dir in output_dirs:
            _write_deterministic_zip(out_dir / "shipmap-markdown.zip", md_files)
            _write_deterministic_zip(out_dir / "shipmap-obsidian.zip", obs_files)
        print(
            f"Exported shipmap-markdown.zip ({len(md_files)} files) and "
            f"shipmap-obsidian.zip ({len(obs_files)} files) to {len(output_dirs)} locations."
        )

    if args.verify or args.verify_only:
        ok, errors = verify_exports(output_dirs)
        if not ok:
            print(f"Export verification FAILED ({len(errors)} error(s)):", file=sys.stderr)
            for err in errors:
                print(f"  - {err}", file=sys.stderr)
            return 1
        print("Export verification PASSED: deterministic archives and all [[wikilinks]] verified.")

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
