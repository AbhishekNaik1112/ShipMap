"""Local SQLite/D1 content loader for shipmap-cli."""

from __future__ import annotations

import json
import sqlite3
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

REPO_ROOT = Path(__file__).resolve().parents[3]


def _ensure_sqlite_db(db_path: Path) -> Path:
    needs_seed = not db_path.is_file()
    if not needs_seed:
        try:
            with sqlite3.connect(db_path) as conn:
                cnt = conn.execute("SELECT COUNT(*) FROM tracks").fetchone()[0]
                if int(cnt) == 0:
                    needs_seed = True
        except sqlite3.Error:
            needs_seed = True

    if needs_seed:
        db_path.parent.mkdir(parents=True, exist_ok=True)
        migrations = [
            REPO_ROOT / "infra" / "d1" / "migrations" / "0001_shipmap_schema.sql",
            REPO_ROOT / "infra" / "d1" / "migrations" / "0002_principles.sql",
            REPO_ROOT / "infra" / "d1" / "migrations" / "0003_first_principles_stage.sql",
        ]
        fixture = REPO_ROOT / "infra" / "d1" / "fixtures" / "ci_fixture.sql"
        if not fixture.is_file():
            raise FileNotFoundError(f"Missing SQLite DB '{db_path}' and CI fixture '{fixture}'.")
        with sqlite3.connect(db_path) as conn:
            conn.execute("PRAGMA foreign_keys = ON;")
            for mig in migrations:
                if mig.is_file():
                    conn.executescript(mig.read_text(encoding="utf-8"))
            conn.executescript(fixture.read_text(encoding="utf-8"))
    return db_path


def _parse_json(raw: Any, default: Any) -> Any:
    if raw is None or raw == "":
        return default
    try:
        return json.loads(str(raw))
    except json.JSONDecodeError:
        return default


@dataclass(frozen=True, slots=True)
class ExerciseInfo:
    id: str
    slug: str
    project_id: str
    track_id: str
    title: str
    order: int
    estimated_minutes: int
    runtime_tier: str
    verification_spec: dict[str, Any]
    starter_files: list[str]
    test_files: list[str]
    starter_file_contents: dict[str, str] = field(default_factory=dict)
    test_file_contents: dict[str, str] = field(default_factory=dict)


@dataclass(frozen=True, slots=True)
class ProjectInfo:
    id: str
    track_id: str
    title: str
    difficulty: str
    estimated_hours: int | float
    runtime_tier: str
    builds_on: list[str]
    exercises: list[ExerciseInfo] = field(default_factory=list)


@dataclass(frozen=True, slots=True)
class TrackInfo:
    id: str
    number: str
    title: str
    tagline: str
    status: str
    builds_on_tracks: list[str]
    project_ids: list[str]


class ContentCatalog:
    """In-memory index of ShipMap tracks, projects, and exercises loaded from SQLite/D1."""

    def __init__(self, db_path: Path) -> None:
        self.db_path = db_path.resolve()
        self.content_dir = self.db_path
        self.tracks: dict[str, TrackInfo] = {}
        self.projects: dict[str, ProjectInfo] = {}
        self.exercises: dict[str, ExerciseInfo] = {}
        self._load()

    def _load(self) -> None:
        resolved = _ensure_sqlite_db(self.db_path)
        with sqlite3.connect(resolved) as conn:
            conn.row_factory = sqlite3.Row

            proj_rows = conn.execute(
                "SELECT * FROM projects ORDER BY track_id, sort_order, id"
            ).fetchall()
            proj_track_map = {str(r["id"]): str(r["track_id"]) for r in proj_rows}

            exercises_by_proj: dict[str, list[ExerciseInfo]] = {}
            for row in conn.execute("SELECT * FROM exercises ORDER BY project_id, order_num, slug"):
                pid = str(row["project_id"])
                slug = str(row["slug"])
                ex_id = str(row["id"])
                starter_items = _parse_json(row["starter_files_json"], [])
                test_items = _parse_json(row["test_files_json"], [])
                starter_contents = {
                    str(item["path"]): str(item.get("content", ""))
                    for item in starter_items
                    if isinstance(item, dict) and "path" in item
                }
                test_contents = {
                    str(item["path"]): str(item.get("content", ""))
                    for item in test_items
                    if isinstance(item, dict) and "path" in item
                }
                ex_info = ExerciseInfo(
                    id=ex_id,
                    slug=slug,
                    project_id=pid,
                    track_id=proj_track_map.get(pid, ""),
                    title=str(row["title"]),
                    order=int(row["order_num"]),
                    estimated_minutes=int(row["estimated_minutes"]),
                    runtime_tier=str(row["runtime_tier"]),
                    verification_spec=dict(_parse_json(row["verification_spec_json"], {})),
                    starter_files=list(starter_contents.keys()),
                    test_files=list(test_contents.keys()),
                    starter_file_contents=starter_contents,
                    test_file_contents=test_contents,
                )
                exercises_by_proj.setdefault(pid, []).append(ex_info)
                self.exercises[ex_id] = ex_info

            projects_by_track: dict[str, list[str]] = {}
            for row in proj_rows:
                pid = str(row["id"])
                tid = str(row["track_id"])
                ex_list = sorted(exercises_by_proj.get(pid, []), key=lambda e: (e.order, e.slug))
                self.projects[pid] = ProjectInfo(
                    id=pid,
                    track_id=tid,
                    title=str(row["title"]),
                    difficulty=str(row["difficulty"]),
                    estimated_hours=int(row["estimated_hours"]),
                    runtime_tier=str(row["runtime_tier"]),
                    builds_on=[str(b) for b in _parse_json(row["builds_on_json"], [])],
                    exercises=ex_list,
                )
                projects_by_track.setdefault(tid, []).append(pid)

            for row in conn.execute("SELECT * FROM tracks ORDER BY sort_order, number, id"):
                tid = str(row["id"])
                status = str(row["status"])
                self.tracks[tid] = TrackInfo(
                    id=tid,
                    number=str(row["number"]),
                    title=str(row["title"]),
                    tagline=str(row["tagline"]),
                    status=status,
                    builds_on_tracks=[str(x) for x in _parse_json(row["builds_on_tracks_json"], [])],
                    project_ids=projects_by_track.get(tid, []) if status == "active" else [],
                )

    def resolve_track(self, track_filter: str) -> TrackInfo:
        """Resolve a track by exact ID or track number (e.g. '01' or '01-core-sde')."""
        cleaned = track_filter.strip()
        if cleaned in self.tracks:
            return self.tracks[cleaned]
        padded = cleaned.zfill(2) if cleaned.isdigit() else cleaned
        for track in self.tracks.values():
            if track.number == cleaned or track.number == padded:
                return track
        raise ValueError(f"Unknown track '{track_filter}'.")

    def list_catalog(
        self,
        *,
        track: str | None = None,
        tier: str | None = None,
        include_inactive: bool = False,
    ) -> list[dict[str, Any]]:
        """Return structured track -> project -> exercise entries matching filters."""
        selected_tracks: list[TrackInfo]
        if track is not None and track.strip():
            selected_tracks = [self.resolve_track(track)]
        else:
            selected_tracks = [
                t for t in self.tracks.values() if include_inactive or t.status == "active"
            ]

        tier_filter = tier.strip() if tier and tier.strip() else None

        output: list[dict[str, Any]] = []
        for tr in selected_tracks:
            track_projects: list[ProjectInfo] = []
            seen_pids: set[str] = set()
            for pid in tr.project_ids:
                if pid in self.projects:
                    track_projects.append(self.projects[pid])
                    seen_pids.add(pid)
            for proj in self.projects.values():
                if proj.track_id == tr.id and proj.id not in seen_pids:
                    track_projects.append(proj)
                    seen_pids.add(proj.id)

            proj_dicts: list[dict[str, Any]] = []
            for proj in track_projects:
                ex_dicts: list[dict[str, Any]] = []
                for ex in proj.exercises:
                    if tier_filter and ex.runtime_tier != tier_filter:
                        continue
                    ex_dicts.append(
                        {
                            "id": ex.id,
                            "slug": ex.slug,
                            "title": ex.title,
                            "order": ex.order,
                            "runtime_tier": ex.runtime_tier,
                            "command": ex.verification_spec.get("command", ""),
                        }
                    )
                if tier_filter and not ex_dicts:
                    continue
                proj_dicts.append(
                    {
                        "id": proj.id,
                        "title": proj.title,
                        "difficulty": proj.difficulty,
                        "runtime_tier": proj.runtime_tier,
                        "exercises": ex_dicts,
                    }
                )

            if tier_filter and not proj_dicts:
                continue

            output.append(
                {
                    "id": tr.id,
                    "number": tr.number,
                    "title": tr.title,
                    "status": tr.status,
                    "projects": proj_dicts,
                }
            )
        return output

    def resolve_exercise(
        self, project_arg: str, exercise_arg: str | None = None
    ) -> tuple[TrackInfo | None, ProjectInfo, ExerciseInfo]:
        """Resolve `<project> [exercise]` or `<project>/<exercise>` to Track/Project/Exercise."""
        raw_proj = project_arg.strip().strip("/")
        raw_ex = exercise_arg.strip().strip("/") if exercise_arg is not None else None

        if raw_ex is None and "/" in raw_proj:
            parts = raw_proj.split("/")
            if len(parts) != 2 or not parts[0] or not parts[1]:
                raise ValueError(
                    f"Invalid exercise specifier '{project_arg}'. Expected '<project>/<exercise>'."
                )
            raw_proj, raw_ex = parts[0].strip(), parts[1].strip()

        if raw_proj not in self.projects:
            raise ValueError(f"Project '{raw_proj}' not found in '{self.db_path}'.")

        proj = self.projects[raw_proj]
        if not proj.exercises:
            raise ValueError(f"Project '{proj.id}' has no exercises defined.")

        selected_ex: ExerciseInfo | None = None
        if raw_ex is None or not raw_ex:
            for ex in proj.exercises:
                if ex.order == 1:
                    selected_ex = ex
                    break
            if selected_ex is None:
                selected_ex = proj.exercises[0]
        else:
            for ex in proj.exercises:
                if raw_ex in (ex.slug, ex.id):
                    selected_ex = ex
                    break
            if selected_ex is None:
                raise ValueError(
                    f"Exercise '{raw_ex}' not found in project '{proj.id}'."
                )

        track = self.tracks.get(proj.track_id)
        return track, proj, selected_ex
