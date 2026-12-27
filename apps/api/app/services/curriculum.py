"""Curriculum loader backed by SQLite/D1 schema + canonical ID normalization."""

from __future__ import annotations

import json
import re
import sqlite3
from dataclasses import dataclass
from pathlib import Path
from threading import Lock
from typing import Any

from app.config import get_settings

WIKILINK_RE = re.compile(r"\[\[([^[\]\r\n]+?)\]\]")
REPO_ROOT = Path(__file__).resolve().parents[4]


def _ensure_sqlite_db(db_path: Path) -> Path:
    """Ensure SQLite curriculum DB exists; auto-seed CI fixture when missing."""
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
            raise FileNotFoundError(f"Missing curriculum database '{db_path}' and CI fixture '{fixture}'.")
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
    if isinstance(raw, (list, dict)):
        return raw
    try:
        return json.loads(str(raw))
    except json.JSONDecodeError:
        return default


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
    """In-memory indexed view of ShipMap's SQLite/D1 curriculum database."""

    def __init__(self, db_path: Path) -> None:
        self.db_path = db_path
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
        resolved = _ensure_sqlite_db(self.db_path)
        with sqlite3.connect(resolved) as conn:
            conn.row_factory = sqlite3.Row

            for row in conn.execute("SELECT * FROM sources ORDER BY id"):
                self.sources[str(row["id"])] = {
                    "id": str(row["id"]),
                    "type": str(row["type"]),
                    "title": str(row["title"]),
                    "authors": _parse_json(row["authors_json"], []),
                    "year": int(row["year"]),
                    "isbn": row["isbn"],
                    "publisher": row["publisher"],
                    "url": str(row["url"]),
                }

            for row in conn.execute("SELECT * FROM concepts ORDER BY id"):
                cid = str(row["id"])
                refs = _parse_json(row["sources_json"], [])
                enriched_sources: list[dict[str, Any]] = []
                for ref in refs:
                    src_id = str(ref.get("source_id", ""))
                    src_meta = self.sources.get(src_id, {})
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
                self.concepts[cid] = {
                    "id": cid,
                    "title": str(row["title"]),
                    "definition": str(row["definition"]),
                    "layman_steps": _parse_json(row["layman_steps_json"], []),
                    "tags": _parse_json(row["tags_json"], []),
                    "sources": refs,
                    "enriched_sources": enriched_sources,
                    "quiz": _parse_json(row["quiz_json"], []),
                    "license": str(row["license"]),
                }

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

            exercises_by_proj: dict[str, list[dict[str, Any]]] = {}
            proj_track_map: dict[str, str] = {}
            for row in conn.execute("SELECT id, track_id FROM projects"):
                proj_track_map[str(row["id"])] = str(row["track_id"])

            for row in conn.execute("SELECT * FROM exercises ORDER BY project_id, order_num, slug"):
                canonical_ex_id = str(row["id"])
                pid = str(row["project_id"])
                slug = str(row["slug"])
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
                ex: dict[str, Any] = {
                    "id": canonical_ex_id,
                    "slug": slug,
                    "project_id": pid,
                    "track_id": proj_track_map.get(pid, ""),
                    "title": str(row["title"]),
                    "order": int(row["order_num"]),
                    "stage": str(row["stage"]),
                    "estimated_minutes": int(row["estimated_minutes"]),
                    "runtime_tier": str(row["runtime_tier"]),
                    "concepts": _parse_json(row["concepts_json"], []),
                    "try_first": _parse_json(row["try_first_json"], []),
                    "scope_guardrails": _parse_json(row["scope_guardrails_json"], []),
                    "verification_spec": _parse_json(row["verification_spec_json"], {}),
                    "starter_files": list(starter_contents.keys()),
                    "test_files": list(test_contents.keys()),
                    "starter_file_contents": starter_contents,
                    "test_file_contents": test_contents,
                    "prompt_md": str(row["prompt_md"]),
                    "layman_steps": _parse_json(row["layman_steps_json"], []),
                    "license": str(row["license"]),
                }
                self.exercises[canonical_ex_id] = ex
                exercises_by_proj.setdefault(pid, []).append(ex)

                if slug in self._bare_exercise_map:
                    self._ambiguous_exercise_slugs.add(slug)
                else:
                    self._bare_exercise_map[slug] = canonical_ex_id

            projects_by_track: dict[str, list[str]] = {}
            for row in conn.execute("SELECT * FROM projects ORDER BY track_id, sort_order, id"):
                pid = str(row["id"])
                tid = str(row["track_id"])
                ex_list = exercises_by_proj.get(pid, [])
                self.projects[pid] = {
                    "id": pid,
                    "track_id": tid,
                    "title": str(row["title"]),
                    "difficulty": str(row["difficulty"]),
                    "stage": str(row["stage"]),
                    "estimated_hours": int(row["estimated_hours"]),
                    "runtime_tier": str(row["runtime_tier"]),
                    "stack": _parse_json(row["stack_json"], []),
                    "builds_on": _parse_json(row["builds_on_json"], []),
                    "first_pass": str(row["first_pass"]),
                    "final_capstone": str(row["final_capstone"]),
                    "read_and_investigate": _parse_json(row["read_and_investigate_json"], []),
                    "overview_md": str(row["overview_md"]),
                    "plain_english_summary": str(row["plain_english_summary"]),
                    "exercises": [ex["slug"] for ex in ex_list],
                    "loaded_exercises": ex_list,
                    "license": str(row["license"]),
                }
                projects_by_track.setdefault(tid, []).append(pid)

            for row in conn.execute("SELECT * FROM tracks ORDER BY sort_order, number, id"):
                tid = str(row["id"])
                status = str(row["status"])
                self.tracks[tid] = {
                    "id": tid,
                    "number": str(row["number"]),
                    "title": str(row["title"]),
                    "tagline": str(row["tagline"]),
                    "status": status,
                    "core_focus": _parse_json(row["core_focus_json"], []),
                    "primary_stack": _parse_json(row["primary_stack_json"], []),
                    "builds_on_tracks": _parse_json(row["builds_on_tracks_json"], []),
                    "projects": projects_by_track.get(tid, []) if status == "active" else [],
                    "planned_projects": _parse_json(row["planned_projects_json"], []),
                    "license": str(row["license"]),
                }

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
    db_path = get_settings().resolved_sqlite_path.resolve()
    key = str(db_path)
    with _store_lock:
        store = _stores.get(key)
        if store is None:
            store = CurriculumStore(db_path)
            _stores[key] = store
        return store
