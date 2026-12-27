"""Bidirectional sync CLI between ShipMap content/ YAML/Markdown and SQLite / Cloudflare D1."""

from __future__ import annotations

import argparse
import json
import re
import sqlite3
import sys
from pathlib import Path
from typing import Any

import yaml

DEFAULT_CC_BY_4_LICENSE = """Creative Commons Attribution 4.0 International (CC BY 4.0)

Copyright (c) 2026 ShipMap Contributors

All curriculum files under `content/` (track definitions, project briefs,
exercise specifications, concept definitions, diagnostic quizzes, and source
registries) are licensed under the Creative Commons Attribution 4.0
International License (CC BY 4.0).

You are free to:
- Share — copy and redistribute the material in any medium or format for any
  purpose, even commercially.
- Adapt — remix, transform, and build upon the material for any purpose, even
  commercially.

Under the following terms:
- Attribution — You must give appropriate credit, provide a link to the
  license, and indicate if changes were made. You may do so in any reasonable
  manner, but not in any way that suggests the licensor endorses you or your
  use.
- No additional restrictions — You may not apply legal terms or technological
  measures that legally restrict others from doing anything the license
  permits.

Full legal code: https://creativecommons.org/licenses/by/4.0/legalcode
"""

DEFAULT_TIMESTAMP = "2026-01-01T00:00:00Z"
DRIVE_PREFIX_RE = re.compile(r"^[a-zA-Z]:")
SAFE_ID_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")


def resolve_contained_path(base_dir: Path, rel_path: str) -> Path:
    """Resolve a relative path safely inside base_dir, rejecting traversal and absolute paths."""
    if not rel_path or not isinstance(rel_path, str):
        raise ValueError("Relative file path must be a non-empty string")
    if (
        rel_path.startswith("/")
        or rel_path.startswith("\\")
        or DRIVE_PREFIX_RE.match(rel_path)
        or Path(rel_path).is_absolute()
    ):
        raise ValueError(f"Absolute path rejected: {rel_path!r}")
    normalized = rel_path.replace("\\", "/")
    segments = normalized.split("/")
    if any(seg in ("", ".", "..") for seg in segments):
        raise ValueError(f"Unsafe path segment rejected: {rel_path!r}")

    resolved_base = base_dir.resolve()
    resolved_target = (resolved_base / Path(*segments)).resolve()
    if not resolved_target.is_relative_to(resolved_base):
        raise ValueError(f"Path traversal rejected: {rel_path!r} escapes {resolved_base}")
    return resolved_target


def validate_safe_slug(value: str, label: str) -> str:
    if not value or not SAFE_ID_RE.match(value):
        raise ValueError(f"Invalid {label} slug {value!r}: must be lowercase kebab-case")
    return value


def _load_yaml(path: Path) -> dict[str, Any]:
    with path.open("r", encoding="utf-8") as fh:
        data = yaml.safe_load(fh)
    if not isinstance(data, dict):
        raise ValueError(f"Expected YAML mapping in {path}")
    return data


def _dump_yaml(data: dict[str, Any]) -> str:
    return yaml.safe_dump(data, sort_keys=False, allow_unicode=True)


def _canonical_json(value: Any) -> str:
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def _map_difficulty_to_stage(difficulty: str, explicit_stage: str | None = None) -> str:
    if explicit_stage in ("beginner", "intermediate", "advanced"):
        return explicit_stage
    if difficulty == "foundation":
        return "beginner"
    if difficulty in ("intermediate", "advanced"):
        return difficulty
    return "intermediate"


def _normalize_layman_steps(raw_steps: Any) -> list[dict[str, str]]:
    if not isinstance(raw_steps, list):
        return []
    normalized: list[dict[str, str]] = []
    for item in raw_steps:
        if isinstance(item, dict):
            title = str(item.get("title") or "").strip()
            explanation = str(item.get("explanation") or "").strip()
            analogy_raw = item.get("analogy")
            analogy = str(analogy_raw).strip() if analogy_raw is not None else ""
            step: dict[str, str] = {
                "title": title,
                "explanation": explanation,
            }
            if analogy:
                step["analogy"] = analogy
            normalized.append(step)
        elif isinstance(item, str) and item.strip():
            text = item.strip()
            normalized.append({"title": text[:120], "explanation": text})
    return normalized


def collect_content_rows(content_dir: Path, timestamp: str) -> dict[str, Any]:
    """Read content/ directory into normalized D1 table row dictionaries."""
    content_dir = content_dir.resolve()

    # 1. Sources
    sources_path = content_dir / "sources" / "books.yaml"
    sources_doc = _load_yaml(sources_path)
    source_rows: list[dict[str, Any]] = []
    for src in sorted(sources_doc.get("sources", []), key=lambda s: str(s["id"])):
        validate_safe_slug(str(src["id"]), "source.id")
        source_rows.append(
            {
                "id": str(src["id"]),
                "type": str(src["type"]),
                "title": str(src["title"]),
                "authors_json": _canonical_json(list(src["authors"])),
                "year": int(src["year"]),
                "isbn": str(src["isbn"]) if src.get("isbn") is not None else None,
                "publisher": str(src["publisher"]) if src.get("publisher") is not None else None,
                "url": str(src["url"]),
                "updated_at": timestamp,
            }
        )

    # 2. Concepts
    concepts_dir = content_dir / "concepts"
    concept_rows: list[dict[str, Any]] = []
    for path in sorted(concepts_dir.glob("*.yaml")):
        c = _load_yaml(path)
        cid = validate_safe_slug(str(c["id"]), "concept.id")
        clean_sources = []
        for ref in c.get("sources", []):
            item: dict[str, Any] = {
                "source_id": str(ref["source_id"]),
                "section": str(ref["section"]),
            }
            if ref.get("url") is not None:
                item["url"] = str(ref["url"])
            clean_sources.append(item)

        layman_steps = _normalize_layman_steps(c.get("layman_steps"))

        concept_rows.append(
            {
                "id": cid,
                "title": str(c["title"]),
                "definition": str(c["definition"]),
                "layman_steps_json": _canonical_json(layman_steps),
                "tags_json": _canonical_json(list(c["tags"])),
                "sources_json": _canonical_json(clean_sources),
                "quiz_json": _canonical_json(list(c["quiz"])),
                "license": str(c.get("license", "CC-BY-4.0")),
                "updated_at": timestamp,
            }
        )

    # 3. Tracks
    tracks_dir = content_dir / "tracks"
    track_rows: list[dict[str, Any]] = []
    project_sort_by_id: dict[str, int] = {}
    raw_tracks: list[dict[str, Any]] = []
    for path in sorted(tracks_dir.glob("*.yaml")):
        t = _load_yaml(path)
        tid = validate_safe_slug(str(t["id"]), "track.id")
        raw_tracks.append(t)
        for idx, pid in enumerate(t.get("projects", []) or []):
            project_sort_by_id[str(pid)] = idx

    raw_tracks.sort(key=lambda t: (int(t["number"]), str(t["id"])))
    for t in raw_tracks:
        track_rows.append(
            {
                "id": str(t["id"]),
                "number": str(t["number"]),
                "title": str(t["title"]),
                "tagline": str(t["tagline"]),
                "status": str(t["status"]),
                "core_focus_json": _canonical_json(list(t["core_focus"])),
                "primary_stack_json": _canonical_json(list(t["primary_stack"])),
                "builds_on_tracks_json": _canonical_json(list(t.get("builds_on_tracks", []) or [])),
                "planned_projects_json": _canonical_json(list(t.get("planned_projects", []) or [])),
                "license": str(t.get("license", "CC-BY-4.0")),
                "sort_order": int(t["number"]),
                "updated_at": timestamp,
            }
        )

    # 4. Projects & Exercises
    projects_dir = content_dir / "projects"
    project_rows: list[dict[str, Any]] = []
    exercise_rows: list[dict[str, Any]] = []

    project_dirs = sorted([d for d in projects_dir.iterdir() if d.is_dir()], key=lambda d: d.name)
    for proj_dir in project_dirs:
        p = _load_yaml(proj_dir / "project.yaml")
        pid = validate_safe_slug(str(p["id"]), "project.id")
        overview_md = (proj_dir / "overview.md").read_text(encoding="utf-8").strip()
        proj_stage = _map_difficulty_to_stage(str(p["difficulty"]), p.get("stage"))
        plain_english_summary = str(p.get("plain_english_summary") or "").strip()

        project_rows.append(
            {
                "id": pid,
                "track_id": str(p["track_id"]),
                "title": str(p["title"]),
                "difficulty": str(p["difficulty"]),
                "stage": proj_stage,
                "estimated_hours": int(p["estimated_hours"]),
                "runtime_tier": str(p["runtime_tier"]),
                "stack_json": _canonical_json(list(p["stack"])),
                "builds_on_json": _canonical_json(list(p.get("builds_on", []) or [])),
                "first_pass": str(p["first_pass"]),
                "final_capstone": str(p["final_capstone"]),
                "read_and_investigate_json": _canonical_json(list(p["read_and_investigate"])),
                "overview_md": overview_md,
                "plain_english_summary": plain_english_summary,
                "license": str(p.get("license", "CC-BY-4.0")),
                "sort_order": project_sort_by_id.get(pid, 0),
                "updated_at": timestamp,
            }
        )

        exercises_dir = proj_dir / "exercises"
        for ex_slug in list(p.get("exercises", [])):
            validate_safe_slug(str(ex_slug), "exercise.slug")
            ex_dir = resolve_contained_path(exercises_dir, str(ex_slug))
            ex = _load_yaml(ex_dir / "exercise.yaml")
            prompt_md = (ex_dir / "prompt.md").read_text(encoding="utf-8").strip()
            ex_stage = _map_difficulty_to_stage(str(p["difficulty"]), ex.get("stage") or proj_stage)
            layman_steps = _normalize_layman_steps(ex.get("layman_steps"))

            starter_dir = ex_dir / "starter"
            starter_payload: list[dict[str, str]] = []
            for rel in list(ex["starter_files"]):
                rel_str = str(rel).replace("\\", "/")
                target = resolve_contained_path(starter_dir, rel_str)
                starter_payload.append(
                    {"path": rel_str, "content": target.read_text(encoding="utf-8")}
                )

            tests_dir = ex_dir / "tests"
            test_payload: list[dict[str, str]] = []
            for rel in list(ex["test_files"]):
                rel_str = str(rel).replace("\\", "/")
                target = resolve_contained_path(tests_dir, rel_str)
                test_payload.append(
                    {"path": rel_str, "content": target.read_text(encoding="utf-8")}
                )

            exercise_rows.append(
                {
                    "id": str(ex["id"]),
                    "project_id": pid,
                    "slug": str(ex["slug"]),
                    "title": str(ex["title"]),
                    "order_num": int(ex["order"]),
                    "stage": ex_stage,
                    "estimated_minutes": int(ex["estimated_minutes"]),
                    "runtime_tier": str(ex["runtime_tier"]),
                    "concepts_json": _canonical_json(list(ex["concepts"])),
                    "try_first_json": _canonical_json(list(ex["try_first"])),
                    "scope_guardrails_json": _canonical_json(list(ex["scope_guardrails"])),
                    "verification_spec_json": _canonical_json(dict(ex["verification_spec"])),
                    "starter_files_json": _canonical_json(starter_payload),
                    "test_files_json": _canonical_json(test_payload),
                    "prompt_md": prompt_md,
                    "layman_steps_json": _canonical_json(layman_steps),
                    "license": str(ex.get("license", "CC-BY-4.0")),
                    "updated_at": timestamp,
                }
            )

    project_rows.sort(key=lambda r: (r["track_id"], r["sort_order"], r["id"]))
    exercise_rows.sort(key=lambda r: (r["project_id"], r["order_num"], r["slug"]))

    return {
        "sources": source_rows,
        "concepts": concept_rows,
        "tracks": track_rows,
        "projects": project_rows,
        "exercises": exercise_rows,
    }


def _sql_literal(value: Any) -> str:
    if value is None:
        return "NULL"
    if isinstance(value, bool):
        return "1" if value else "0"
    if isinstance(value, (int, float)):
        return str(value)
    text = str(value).replace("\x00", "").replace("'", "''")
    return f"'{text}'"


def _build_upsert_sql(table: str, columns: list[str], conflict_col: str, row: dict[str, Any]) -> str:
    col_list = ", ".join(columns)
    vals = ", ".join(_sql_literal(row[col]) for col in columns)
    updates = ", ".join(f"{col} = excluded.{col}" for col in columns if col != conflict_col)
    return (
        f"INSERT INTO {table} ({col_list}) VALUES ({vals}) "
        f"ON CONFLICT({conflict_col}) DO UPDATE SET {updates};"
    )


def generate_sql_file(content_dir: Path, out_sql: Path, timestamp: str) -> dict[str, int]:
    """Generate deterministic, idempotent SQL seed file from content/."""
    rows = collect_content_rows(content_dir, timestamp)
    lines: list[str] = [
        "-- Generated by scripts/sync_d1_content.py (deterministic idempotent seed)",
        "PRAGMA foreign_keys = ON;",
        "",
    ]

    source_cols = ["id", "type", "title", "authors_json", "year", "isbn", "publisher", "url", "updated_at"]
    for r in rows["sources"]:
        lines.append(_build_upsert_sql("sources", source_cols, "id", r))

    lines.append("")
    concept_cols = ["id", "title", "definition", "layman_steps_json", "tags_json", "sources_json", "quiz_json", "license", "updated_at"]
    for r in rows["concepts"]:
        lines.append(_build_upsert_sql("concepts", concept_cols, "id", r))

    lines.append("")
    track_cols = [
        "id", "number", "title", "tagline", "status",
        "core_focus_json", "primary_stack_json", "builds_on_tracks_json",
        "planned_projects_json", "license", "sort_order", "updated_at",
    ]
    for r in rows["tracks"]:
        lines.append(_build_upsert_sql("tracks", track_cols, "id", r))

    lines.append("")
    project_cols = [
        "id", "track_id", "title", "difficulty", "stage", "estimated_hours",
        "runtime_tier", "stack_json", "builds_on_json", "first_pass",
        "final_capstone", "read_and_investigate_json", "overview_md",
        "plain_english_summary", "license", "sort_order", "updated_at",
    ]
    for r in rows["projects"]:
        lines.append(_build_upsert_sql("projects", project_cols, "id", r))

    lines.append("")
    exercise_cols = [
        "id", "project_id", "slug", "title", "order_num", "stage",
        "estimated_minutes", "runtime_tier", "concepts_json", "try_first_json",
        "scope_guardrails_json", "verification_spec_json", "starter_files_json",
        "test_files_json", "prompt_md", "layman_steps_json", "license", "updated_at",
    ]
    for r in rows["exercises"]:
        lines.append(_build_upsert_sql("exercises", exercise_cols, "id", r))

    lines.append("")
    out_sql.parent.mkdir(parents=True, exist_ok=True)
    out_sql.write_text("\n".join(lines), encoding="utf-8")

    return {k: len(v) for k, v in rows.items()}


def seed_sqlite_db(
    content_dir: Path,
    migration_path: Path,
    db_path: Path,
    timestamp: str,
) -> dict[str, int]:
    """Apply migration and seed SQLite DB with 100% parameterized '?' bindings."""
    rows = collect_content_rows(content_dir, timestamp)
    ddl = migration_path.read_text(encoding="utf-8")

    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(db_path))
    try:
        conn.execute("PRAGMA foreign_keys = ON;")
        conn.executescript(ddl)
        conn.execute("PRAGMA foreign_keys = ON;")

        with conn:
            conn.executemany(
                """
                INSERT INTO sources (id, type, title, authors_json, year, isbn, publisher, url, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                  type = excluded.type,
                  title = excluded.title,
                  authors_json = excluded.authors_json,
                  year = excluded.year,
                  isbn = excluded.isbn,
                  publisher = excluded.publisher,
                  url = excluded.url,
                  updated_at = excluded.updated_at
                """,
                [
                    (
                        r["id"], r["type"], r["title"], r["authors_json"], r["year"],
                        r["isbn"], r["publisher"], r["url"], r["updated_at"],
                    )
                    for r in rows["sources"]
                ],
            )

            conn.executemany(
                """
                INSERT INTO concepts (id, title, definition, layman_steps_json, tags_json, sources_json, quiz_json, license, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                  title = excluded.title,
                  definition = excluded.definition,
                  layman_steps_json = excluded.layman_steps_json,
                  tags_json = excluded.tags_json,
                  sources_json = excluded.sources_json,
                  quiz_json = excluded.quiz_json,
                  license = excluded.license,
                  updated_at = excluded.updated_at
                """,
                [
                    (
                        r["id"], r["title"], r["definition"], r["layman_steps_json"],
                        r["tags_json"], r["sources_json"], r["quiz_json"],
                        r["license"], r["updated_at"],
                    )
                    for r in rows["concepts"]
                ],
            )

            conn.executemany(
                """
                INSERT INTO tracks (
                  id, number, title, tagline, status, core_focus_json, primary_stack_json,
                  builds_on_tracks_json, planned_projects_json, license, sort_order, updated_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                  number = excluded.number,
                  title = excluded.title,
                  tagline = excluded.tagline,
                  status = excluded.status,
                  core_focus_json = excluded.core_focus_json,
                  primary_stack_json = excluded.primary_stack_json,
                  builds_on_tracks_json = excluded.builds_on_tracks_json,
                  planned_projects_json = excluded.planned_projects_json,
                  license = excluded.license,
                  sort_order = excluded.sort_order,
                  updated_at = excluded.updated_at
                """,
                [
                    (
                        r["id"], r["number"], r["title"], r["tagline"], r["status"],
                        r["core_focus_json"], r["primary_stack_json"],
                        r["builds_on_tracks_json"], r["planned_projects_json"],
                        r["license"], r["sort_order"], r["updated_at"],
                    )
                    for r in rows["tracks"]
                ],
            )

            conn.executemany(
                """
                INSERT INTO projects (
                  id, track_id, title, difficulty, stage, estimated_hours, runtime_tier,
                  stack_json, builds_on_json, first_pass, final_capstone,
                  read_and_investigate_json, overview_md, plain_english_summary,
                  license, sort_order, updated_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                  track_id = excluded.track_id,
                  title = excluded.title,
                  difficulty = excluded.difficulty,
                  stage = excluded.stage,
                  estimated_hours = excluded.estimated_hours,
                  runtime_tier = excluded.runtime_tier,
                  stack_json = excluded.stack_json,
                  builds_on_json = excluded.builds_on_json,
                  first_pass = excluded.first_pass,
                  final_capstone = excluded.final_capstone,
                  read_and_investigate_json = excluded.read_and_investigate_json,
                  overview_md = excluded.overview_md,
                  plain_english_summary = excluded.plain_english_summary,
                  license = excluded.license,
                  sort_order = excluded.sort_order,
                  updated_at = excluded.updated_at
                """,
                [
                    (
                        r["id"], r["track_id"], r["title"], r["difficulty"], r["stage"],
                        r["estimated_hours"], r["runtime_tier"], r["stack_json"],
                        r["builds_on_json"], r["first_pass"], r["final_capstone"],
                        r["read_and_investigate_json"], r["overview_md"],
                        r["plain_english_summary"], r["license"], r["sort_order"],
                        r["updated_at"],
                    )
                    for r in rows["projects"]
                ],
            )

            conn.executemany(
                """
                INSERT INTO exercises (
                  id, project_id, slug, title, order_num, stage, estimated_minutes,
                  runtime_tier, concepts_json, try_first_json, scope_guardrails_json,
                  verification_spec_json, starter_files_json, test_files_json,
                  prompt_md, layman_steps_json, license, updated_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(id) DO UPDATE SET
                  project_id = excluded.project_id,
                  slug = excluded.slug,
                  title = excluded.title,
                  order_num = excluded.order_num,
                  stage = excluded.stage,
                  estimated_minutes = excluded.estimated_minutes,
                  runtime_tier = excluded.runtime_tier,
                  concepts_json = excluded.concepts_json,
                  try_first_json = excluded.try_first_json,
                  scope_guardrails_json = excluded.scope_guardrails_json,
                  verification_spec_json = excluded.verification_spec_json,
                  starter_files_json = excluded.starter_files_json,
                  test_files_json = excluded.test_files_json,
                  prompt_md = excluded.prompt_md,
                  layman_steps_json = excluded.layman_steps_json,
                  license = excluded.license,
                  updated_at = excluded.updated_at
                """,
                [
                    (
                        r["id"], r["project_id"], r["slug"], r["title"], r["order_num"],
                        r["stage"], r["estimated_minutes"], r["runtime_tier"],
                        r["concepts_json"], r["try_first_json"], r["scope_guardrails_json"],
                        r["verification_spec_json"], r["starter_files_json"],
                        r["test_files_json"], r["prompt_md"], r["layman_steps_json"],
                        r["license"], r["updated_at"],
                    )
                    for r in rows["exercises"]
                ],
            )

        counts: dict[str, int] = {}
        for table in ("tracks", "projects", "exercises", "concepts", "sources"):
            row = conn.execute(f"SELECT COUNT(*) FROM {table}").fetchone()
            counts[table] = int(row[0]) if row else 0
            if counts[table] < len(rows[table]):
                raise RuntimeError(
                    f"Row count mismatch for {table}: expected >= {len(rows[table])}, got {counts[table]}"
                )
        return counts
    finally:
        conn.close()


def export_sqlite_to_content(db_path: Path, out_dir: Path, license_source: Path | None = None) -> dict[str, int]:
    """Export SQLite curriculum rows back into a valid content/ YAML/Markdown tree."""
    out_dir = out_dir.resolve()
    out_dir.mkdir(parents=True, exist_ok=True)

    if license_source is not None and license_source.is_file():
        license_text = license_source.read_text(encoding="utf-8")
    else:
        license_text = DEFAULT_CC_BY_4_LICENSE
    (out_dir / "LICENSE").write_text(license_text, encoding="utf-8")

    conn = sqlite3.connect(str(db_path))
    conn.row_factory = sqlite3.Row
    try:
        conn.execute("PRAGMA foreign_keys = ON;")

        # 1. Sources -> sources/books.yaml
        source_rows = conn.execute(
            "SELECT id, type, title, authors_json, year, isbn, publisher, url FROM sources ORDER BY id"
        ).fetchall()
        sources_list: list[dict[str, Any]] = []
        for r in source_rows:
            entry: dict[str, Any] = {
                "id": r["id"],
                "type": r["type"],
                "title": r["title"],
                "authors": json.loads(r["authors_json"]),
                "year": int(r["year"]),
            }
            if r["isbn"] is not None:
                entry["isbn"] = r["isbn"]
            if r["publisher"] is not None:
                entry["publisher"] = r["publisher"]
            entry["url"] = r["url"]
            sources_list.append(entry)

        sources_dir = out_dir / "sources"
        sources_dir.mkdir(parents=True, exist_ok=True)
        (sources_dir / "books.yaml").write_text(
            _dump_yaml({"license": "CC-BY-4.0", "sources": sources_list}),
            encoding="utf-8",
        )

        # 2. Concepts -> concepts/<id>.yaml
        concept_rows = conn.execute(
            "SELECT id, title, license, definition, layman_steps_json, tags_json, sources_json, quiz_json FROM concepts ORDER BY id"
        ).fetchall()
        concepts_dir = out_dir / "concepts"
        concepts_dir.mkdir(parents=True, exist_ok=True)
        for r in concept_rows:
            cid = validate_safe_slug(r["id"], "concept.id")
            clean_sources: list[dict[str, Any]] = []
            for ref in json.loads(r["sources_json"]):
                item: dict[str, Any] = {
                    "source_id": ref["source_id"],
                    "section": ref["section"],
                }
                if ref.get("url") is not None:
                    item["url"] = ref["url"]
                clean_sources.append(item)

            concept_doc = {
                "id": cid,
                "title": r["title"],
                "license": r["license"],
                "definition": r["definition"],
                "layman_steps": _normalize_layman_steps(json.loads(r["layman_steps_json"])),
                "tags": json.loads(r["tags_json"]),
                "sources": clean_sources,
                "quiz": json.loads(r["quiz_json"]),
            }
            target = resolve_contained_path(concepts_dir, f"{cid}.yaml")
            target.write_text(_dump_yaml(concept_doc), encoding="utf-8")

        # 3. Tracks -> tracks/<id>.yaml
        track_rows = conn.execute(
            """
            SELECT id, number, title, tagline, status, core_focus_json, primary_stack_json,
                   builds_on_tracks_json, planned_projects_json, license
            FROM tracks
            ORDER BY sort_order, number, id
            """
        ).fetchall()
        tracks_dir = out_dir / "tracks"
        tracks_dir.mkdir(parents=True, exist_ok=True)
        for r in track_rows:
            tid = validate_safe_slug(r["id"], "track.id")
            proj_id_rows = conn.execute(
                "SELECT id FROM projects WHERE track_id = ? ORDER BY sort_order, id",
                (tid,),
            ).fetchall()
            track_projects = [pr["id"] for pr in proj_id_rows] if r["status"] == "active" else []
            track_doc = {
                "id": tid,
                "number": r["number"],
                "title": r["title"],
                "tagline": r["tagline"],
                "status": r["status"],
                "core_focus": json.loads(r["core_focus_json"]),
                "primary_stack": json.loads(r["primary_stack_json"]),
                "builds_on_tracks": json.loads(r["builds_on_tracks_json"]),
                "projects": track_projects,
                "planned_projects": json.loads(r["planned_projects_json"]),
                "license": r["license"],
            }
            target = resolve_contained_path(tracks_dir, f"{tid}.yaml")
            target.write_text(_dump_yaml(track_doc), encoding="utf-8")

        # 4. Projects & Exercises
        project_rows = conn.execute(
            """
            SELECT id, track_id, title, difficulty, stage, estimated_hours, runtime_tier,
                   stack_json, builds_on_json, first_pass, final_capstone,
                   read_and_investigate_json, overview_md, plain_english_summary, license
            FROM projects
            ORDER BY sort_order, id
            """
        ).fetchall()
        projects_dir = out_dir / "projects"
        projects_dir.mkdir(parents=True, exist_ok=True)

        total_exercises = 0
        for pr in project_rows:
            pid = validate_safe_slug(pr["id"], "project.id")
            proj_dir = resolve_contained_path(projects_dir, pid)
            proj_dir.mkdir(parents=True, exist_ok=True)

            ex_rows = conn.execute(
                """
                SELECT id, slug, title, order_num, stage, estimated_minutes, runtime_tier,
                       concepts_json, layman_steps_json, try_first_json, scope_guardrails_json,
                       verification_spec_json, starter_files_json, test_files_json,
                       prompt_md, license
                FROM exercises
                WHERE project_id = ?
                ORDER BY order_num, slug
                """,
                (pid,),
            ).fetchall()

            ex_slugs = [validate_safe_slug(ex["slug"], "exercise.slug") for ex in ex_rows]
            project_doc = {
                "id": pid,
                "track_id": pr["track_id"],
                "title": pr["title"],
                "difficulty": pr["difficulty"],
                "stage": pr["stage"],
                "estimated_hours": int(pr["estimated_hours"]),
                "runtime_tier": pr["runtime_tier"],
                "stack": json.loads(pr["stack_json"]),
                "builds_on": json.loads(pr["builds_on_json"]),
                "plain_english_summary": pr["plain_english_summary"],
                "first_pass": pr["first_pass"],
                "final_capstone": pr["final_capstone"],
                "read_and_investigate": json.loads(pr["read_and_investigate_json"]),
                "exercises": ex_slugs,
                "license": pr["license"],
            }
            (proj_dir / "project.yaml").write_text(_dump_yaml(project_doc), encoding="utf-8")
            overview_text = pr["overview_md"].rstrip() + "\n"
            (proj_dir / "overview.md").write_text(overview_text, encoding="utf-8")

            exercises_dir = proj_dir / "exercises"
            exercises_dir.mkdir(parents=True, exist_ok=True)
            for ex in ex_rows:
                total_exercises += 1
                ex_slug = validate_safe_slug(ex["slug"], "exercise.slug")
                ex_dir = resolve_contained_path(exercises_dir, ex_slug)
                ex_dir.mkdir(parents=True, exist_ok=True)

                starter_items = json.loads(ex["starter_files_json"])
                test_items = json.loads(ex["test_files_json"])

                starter_paths: list[str] = []
                starter_dir = ex_dir / "starter"
                starter_dir.mkdir(parents=True, exist_ok=True)
                for item in starter_items:
                    rel_path = str(item["path"])
                    target = resolve_contained_path(starter_dir, rel_path)
                    target.parent.mkdir(parents=True, exist_ok=True)
                    target.write_text(str(item["content"]), encoding="utf-8")
                    starter_paths.append(rel_path.replace("\\", "/"))

                test_paths: list[str] = []
                tests_dir = ex_dir / "tests"
                tests_dir.mkdir(parents=True, exist_ok=True)
                for item in test_items:
                    rel_path = str(item["path"])
                    target = resolve_contained_path(tests_dir, rel_path)
                    target.parent.mkdir(parents=True, exist_ok=True)
                    target.write_text(str(item["content"]), encoding="utf-8")
                    test_paths.append(rel_path.replace("\\", "/"))

                ex_doc = {
                    "id": ex["id"],
                    "slug": ex_slug,
                    "title": ex["title"],
                    "order": int(ex["order_num"]),
                    "stage": ex["stage"],
                    "estimated_minutes": int(ex["estimated_minutes"]),
                    "runtime_tier": ex["runtime_tier"],
                    "concepts": json.loads(ex["concepts_json"]),
                    "layman_steps": _normalize_layman_steps(json.loads(ex["layman_steps_json"])),
                    "try_first": json.loads(ex["try_first_json"]),
                    "scope_guardrails": json.loads(ex["scope_guardrails_json"]),
                    "verification_spec": json.loads(ex["verification_spec_json"]),
                    "starter_files": starter_paths,
                    "test_files": test_paths,
                    "license": ex["license"],
                }
                (ex_dir / "exercise.yaml").write_text(_dump_yaml(ex_doc), encoding="utf-8")
                prompt_text = ex["prompt_md"].rstrip() + "\n"
                (ex_dir / "prompt.md").write_text(prompt_text, encoding="utf-8")

        return {
            "tracks": len(track_rows),
            "projects": len(project_rows),
            "exercises": total_exercises,
            "concepts": len(concept_rows),
            "sources": len(source_rows),
        }
    finally:
        conn.close()


def main() -> int:
    repo_root = Path(__file__).resolve().parent.parent
    parser = argparse.ArgumentParser(
        description="Sync ShipMap curriculum between content/ and SQLite / Cloudflare D1."
    )
    parser.add_argument(
        "--content-dir",
        type=Path,
        default=repo_root / "content",
        help="Path to content/ directory (default: <repo>/content)",
    )
    parser.add_argument(
        "--migration",
        type=Path,
        default=repo_root / "infra" / "d1" / "migrations" / "0001_shipmap_schema.sql",
        help="Path to 0001_shipmap_schema.sql",
    )
    parser.add_argument(
        "--timestamp",
        type=str,
        default=DEFAULT_TIMESTAMP,
        help="Deterministic ISO-8601 timestamp for updated_at columns",
    )

    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--generate-sql", type=Path, help="Output deterministic SQL seed file path")
    mode.add_argument("--seed-sqlite", type=Path, help="SQLite DB file path to migrate and seed")
    mode.add_argument("--export-content", type=Path, help="SQLite DB file path to export to YAML/MD")

    parser.add_argument(
        "--out-dir",
        type=Path,
        help="Output directory for --export-content",
    )

    args = parser.parse_args()

    if args.export_content is not None and args.out_dir is None:
        parser.error("--export-content requires --out-dir")

    if args.generate_sql is not None:
        counts = generate_sql_file(args.content_dir, args.generate_sql, args.timestamp)
        print(
            f"Generated SQL seed at {args.generate_sql}: "
            f"{counts['tracks']} tracks, {counts['projects']} projects, "
            f"{counts['exercises']} exercises, {counts['concepts']} concepts, "
            f"{counts['sources']} sources."
        )
        return 0

    if args.seed_sqlite is not None:
        counts = seed_sqlite_db(args.content_dir, args.migration, args.seed_sqlite, args.timestamp)
        print(
            f"Seeded SQLite DB at {args.seed_sqlite}: "
            f"{counts['tracks']} tracks, {counts['projects']} projects, "
            f"{counts['exercises']} exercises, {counts['concepts']} concepts, "
            f"{counts['sources']} sources."
        )
        return 0

    if args.export_content is not None:
        license_src = args.content_dir / "LICENSE"
        counts = export_sqlite_to_content(args.export_content, args.out_dir, license_src)
        print(
            f"Exported content to {args.out_dir}: "
            f"{counts['tracks']} tracks, {counts['projects']} projects, "
            f"{counts['exercises']} exercises, {counts['concepts']} concepts, "
            f"{counts['sources']} sources."
        )
        return 0

    return 1


if __name__ == "__main__":
    raise SystemExit(main())
