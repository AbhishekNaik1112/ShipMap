"""Local YAML content loader for shipmap-cli."""

from __future__ import annotations

from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import yaml


def _load_yaml(path: Path) -> dict[str, Any]:
    with path.open("r", encoding="utf-8") as fh:
        data = yaml.safe_load(fh)
    return data if isinstance(data, dict) else {}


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
    exercise_dir: Path


@dataclass(frozen=True, slots=True)
class ProjectInfo:
    id: str
    track_id: str
    title: str
    difficulty: str
    estimated_hours: int | float
    runtime_tier: str
    builds_on: list[str]
    project_dir: Path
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
    """In-memory index of ShipMap tracks, projects, and exercises from content/."""

    def __init__(self, content_dir: Path) -> None:
        self.content_dir = content_dir.resolve()
        self.tracks: dict[str, TrackInfo] = {}
        self.projects: dict[str, ProjectInfo] = {}
        self.exercises: dict[str, ExerciseInfo] = {}
        self._load()

    def _load(self) -> None:
        tracks_dir = self.content_dir / "tracks"
        loaded_tracks: list[TrackInfo] = []
        if tracks_dir.is_dir():
            for path in sorted(tracks_dir.glob("*.yaml")):
                raw = _load_yaml(path)
                tid = str(raw.get("id", "")).strip()
                if not tid:
                    continue
                loaded_tracks.append(
                    TrackInfo(
                        id=tid,
                        number=str(raw.get("number", "")).strip(),
                        title=str(raw.get("title", tid)).strip(),
                        tagline=str(raw.get("tagline", "")).strip(),
                        status=str(raw.get("status", "metadata_only")).strip(),
                        builds_on_tracks=[str(x) for x in raw.get("builds_on_tracks", [])],
                        project_ids=[str(x) for x in raw.get("projects", [])],
                    )
                )
        loaded_tracks.sort(key=lambda t: (t.number, t.id))
        for track in loaded_tracks:
            self.tracks[track.id] = track

        projects_dir = self.content_dir / "projects"
        if projects_dir.is_dir():
            for proj_dir in sorted(d for d in projects_dir.iterdir() if d.is_dir()):
                proj_yaml = proj_dir / "project.yaml"
                if not proj_yaml.is_file():
                    continue
                raw_proj = _load_yaml(proj_yaml)
                pid = str(raw_proj.get("id", "")).strip()
                if not pid:
                    continue
                track_id = str(raw_proj.get("track_id", "")).strip()

                exercise_slugs = [str(s) for s in raw_proj.get("exercises", [])]
                if not exercise_slugs and (proj_dir / "exercises").is_dir():
                    exercise_slugs = sorted(
                        d.name for d in (proj_dir / "exercises").iterdir() if d.is_dir()
                    )

                ex_list: list[ExerciseInfo] = []
                for ex_slug in exercise_slugs:
                    ex_dir = proj_dir / "exercises" / ex_slug
                    ex_yaml = ex_dir / "exercise.yaml"
                    if not ex_yaml.is_file():
                        continue
                    raw_ex = _load_yaml(ex_yaml)
                    ex_id = str(raw_ex.get("id", f"{pid}/{ex_slug}")).strip()
                    slug = str(raw_ex.get("slug", ex_slug)).strip()
                    ex_info = ExerciseInfo(
                        id=ex_id,
                        slug=slug,
                        project_id=pid,
                        track_id=track_id,
                        title=str(raw_ex.get("title", slug)).strip(),
                        order=int(raw_ex.get("order", len(ex_list) + 1)),
                        estimated_minutes=int(raw_ex.get("estimated_minutes", 0)),
                        runtime_tier=str(
                            raw_ex.get("runtime_tier", raw_proj.get("runtime_tier", "local_cli"))
                        ).strip(),
                        verification_spec=dict(raw_ex.get("verification_spec", {})),
                        starter_files=[str(f) for f in raw_ex.get("starter_files", [])],
                        test_files=[str(f) for f in raw_ex.get("test_files", [])],
                        exercise_dir=ex_dir,
                    )
                    ex_list.append(ex_info)
                    self.exercises[ex_id] = ex_info

                ex_list.sort(key=lambda e: (e.order, e.slug))
                self.projects[pid] = ProjectInfo(
                    id=pid,
                    track_id=track_id,
                    title=str(raw_proj.get("title", pid)).strip(),
                    difficulty=str(raw_proj.get("difficulty", "")).strip(),
                    estimated_hours=raw_proj.get("estimated_hours", 0),
                    runtime_tier=str(raw_proj.get("runtime_tier", "local_cli")).strip(),
                    builds_on=[str(b) for b in raw_proj.get("builds_on", [])],
                    project_dir=proj_dir,
                    exercises=ex_list,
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
            raise ValueError(f"Project '{raw_proj}' not found in '{self.content_dir}'.")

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
