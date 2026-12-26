"""Curriculum loader, canonical ID normalizer, and wikilink extractor."""

from __future__ import annotations

import re
from dataclasses import dataclass
from pathlib import Path
from threading import Lock
from typing import Any

import yaml

from app.config import get_settings

WIKILINK_RE = re.compile(r"\[\[([^[\]\r\n]+?)\]\]")


def _load_yaml(path: Path) -> dict[str, Any]:
    with path.open("r", encoding="utf-8") as fh:
        data = yaml.safe_load(fh)
    return data if isinstance(data, dict) else {}


def _read_dir_files(directory: Path, file_names: list[str] | None = None) -> dict[str, str]:
    if not directory.is_dir():
        return {}
    files: dict[str, str] = {}
    if file_names:
        for rel in file_names:
            target = (directory / rel).resolve()
            if target.is_file() and directory.resolve() in target.parents:
                files[rel] = target.read_text(encoding="utf-8")
        return files

    for path in sorted(directory.rglob("*")):
        if not path.is_file():
            continue
        if "__pycache__" in path.parts or path.suffix == ".pyc":
            continue
        rel = path.relative_to(directory).as_posix()
        files[rel] = path.read_text(encoding="utf-8")
    return files


@dataclass(slots=True)
class QuizCardMeta:
    quiz_item_id: str
    concept_id: str
    quiz_id: str
    concept_title: str
    tags: list[str]
    question: str
    expected_answer: str
    explanation: str
    common_misconception: str
    sources: list[dict[str, Any]]
    order_index: int


class CurriculumStore:
    """In-memory parsed representation of ShipMap's content/ directory."""

    def __init__(self, content_dir: Path) -> None:
        self.content_dir = content_dir
        self.sources: dict[str, dict[str, Any]] = {}
        self.concepts: dict[str, dict[str, Any]] = {}
        self.tracks: dict[str, dict[str, Any]] = {}
        self.projects: dict[str, dict[str, Any]] = {}
        self.exercises: dict[str, dict[str, Any]] = {}
        self._bare_exercise_map: dict[str, str] = {}
        self._ambiguous_exercise_slugs: set[str] = set()
        self.quiz_cards: dict[str, QuizCardMeta] = {}
        self.ordered_quiz_ids: list[str] = []
        self._bare_quiz_map: dict[str, str] = {}
        self._ambiguous_quiz_ids: set[str] = set()
        self._load()

    def _load(self) -> None:
        sources_path = self.content_dir / "sources" / "books.yaml"
        if sources_path.is_file():
            sources_yaml = _load_yaml(sources_path)
            for src in sources_yaml.get("sources", []):
                if isinstance(src, dict) and "id" in src:
                    self.sources[str(src["id"])] = src

        concepts_dir = self.content_dir / "concepts"
        if concepts_dir.is_dir():
            for path in sorted(concepts_dir.glob("*.yaml")):
                concept = _load_yaml(path)
                cid = str(concept["id"])
                enriched_sources: list[dict[str, Any]] = []
                for ref in concept.get("sources", []):
                    src_meta = self.sources.get(str(ref.get("source_id", "")), {})
                    enriched_sources.append(
                        {
                            "source_id": ref.get("source_id"),
                            "section": ref.get("section"),
                            "url": ref.get("url") or src_meta.get("url"),
                            "title": src_meta.get("title"),
                            "type": src_meta.get("type"),
                            "authors": src_meta.get("authors", []),
                            "year": src_meta.get("year"),
                        }
                    )
                concept["enriched_sources"] = enriched_sources
                self.concepts[cid] = concept

        # Build deterministic quiz card catalog ordered by (concept_id, quiz_index)
        order_idx = 0
        for cid in sorted(self.concepts):
            concept = self.concepts[cid]
            for quiz in concept.get("quiz", []):
                qid = str(quiz["id"])
                canonical_id = f"{cid}:{qid}"
                meta = QuizCardMeta(
                    quiz_item_id=canonical_id,
                    concept_id=cid,
                    quiz_id=qid,
                    concept_title=str(concept.get("title", cid)),
                    tags=list(concept.get("tags", [])),
                    question=str(quiz["question"]),
                    expected_answer=str(quiz["expected_answer"]),
                    explanation=str(quiz["explanation"]),
                    common_misconception=str(quiz["common_misconception"]),
                    sources=list(concept.get("enriched_sources", [])),
                    order_index=order_idx,
                )
                self.quiz_cards[canonical_id] = meta
                self.ordered_quiz_ids.append(canonical_id)
                order_idx += 1

                if qid in self._bare_quiz_map:
                    self._ambiguous_quiz_ids.add(qid)
                else:
                    self._bare_quiz_map[qid] = canonical_id

        tracks_dir = self.content_dir / "tracks"
        if tracks_dir.is_dir():
            loaded_tracks: list[dict[str, Any]] = []
            for path in sorted(tracks_dir.glob("*.yaml")):
                loaded_tracks.append(_load_yaml(path))
            loaded_tracks.sort(key=lambda t: str(t.get("number", "")))
            for track in loaded_tracks:
                self.tracks[str(track["id"])] = track

        projects_dir = self.content_dir / "projects"
        if projects_dir.is_dir():
            for proj_dir in sorted(d for d in projects_dir.iterdir() if d.is_dir()):
                proj = _load_yaml(proj_dir / "project.yaml")
                pid = str(proj["id"])
                overview_path = proj_dir / "overview.md"
                proj["overview_md"] = (
                    overview_path.read_text(encoding="utf-8").strip()
                    if overview_path.is_file()
                    else ""
                )
                exercises_list: list[dict[str, Any]] = []
                for ex_slug in proj.get("exercises", []):
                    ex_dir = proj_dir / "exercises" / str(ex_slug)
                    ex = _load_yaml(ex_dir / "exercise.yaml")
                    canonical_ex_id = str(ex["id"])
                    prompt_path = ex_dir / "prompt.md"
                    ex["project_id"] = pid
                    ex["track_id"] = proj.get("track_id")
                    ex["prompt_md"] = (
                        prompt_path.read_text(encoding="utf-8").strip()
                        if prompt_path.is_file()
                        else ""
                    )
                    ex["starter_file_contents"] = _read_dir_files(
                        ex_dir / "starter", ex.get("starter_files")
                    )
                    ex["test_file_contents"] = _read_dir_files(
                        ex_dir / "tests", ex.get("test_files")
                    )
                    self.exercises[canonical_ex_id] = ex
                    exercises_list.append(ex)

                    slug = str(ex.get("slug", ex_slug))
                    if slug in self._bare_exercise_map:
                        self._ambiguous_exercise_slugs.add(slug)
                    else:
                        self._bare_exercise_map[slug] = canonical_ex_id

                proj["loaded_exercises"] = exercises_list
                self.projects[pid] = proj

    def normalize_exercise_id(self, raw_slug: str) -> str | None:
        cleaned = raw_slug.strip().strip("/")
        if cleaned in self.exercises:
            return cleaned
        if cleaned in self._bare_exercise_map and cleaned not in self._ambiguous_exercise_slugs:
            return self._bare_exercise_map[cleaned]
        return None

    def normalize_note_target(self, raw_target: str) -> tuple[str, str] | None:
        """Return (canonical_exercise_id, project_id) or None."""
        cleaned = raw_target.strip().strip("/")
        if cleaned.startswith("__project__:"):
            project_id = cleaned.split(":", 1)[1]
            if project_id in self.projects:
                return f"__project__:{project_id}", project_id
            return None
        normalized = self.normalize_exercise_id(cleaned)
        if normalized is None:
            return None
        return normalized, str(self.exercises[normalized]["project_id"])

    def normalize_quiz_item_id(self, raw_id: str) -> str | None:
        cleaned = raw_id.strip()
        if cleaned in self.quiz_cards:
            return cleaned
        if cleaned in self._bare_quiz_map and cleaned not in self._ambiguous_quiz_ids:
            return self._bare_quiz_map[cleaned]
        return None

    def extract_linked_projects(self, markdown: str) -> list[str]:
        """Extract sorted unique valid project IDs from [[slug]] / [[project/exercise]] links."""
        found: set[str] = set()
        for match in WIKILINK_RE.finditer(markdown):
            token = match.group(1).strip()
            if not token:
                continue
            if token in self.projects:
                found.add(token)
                continue
            if "/" in token:
                candidate_proj = token.split("/", 1)[0].strip()
                if candidate_proj in self.projects:
                    found.add(candidate_proj)
        return sorted(found)


_store_lock = Lock()
_stores: dict[str, CurriculumStore] = {}


def get_curriculum_store() -> CurriculumStore:
    content_dir = get_settings().resolved_content_dir.resolve()
    key = str(content_dir)
    with _store_lock:
        store = _stores.get(key)
        if store is None:
            store = CurriculumStore(content_dir)
            _stores[key] = store
        return store
