"""Curriculum read endpoints backed by content/ YAML & Markdown with caching."""

from __future__ import annotations

from fastapi import APIRouter, Depends

from app.cache import MemoryCacheBackend, RedisCacheBackend
from app.dependencies import get_cache
from app.security import ApiError
from app.services.curriculum import get_curriculum_store

router = APIRouter(tags=["curriculum"])

_CURRICULUM_CACHE_TTL = 300


def _resolve_stage(difficulty: object, explicit_stage: object = None) -> str:
    if explicit_stage in ("first_principles", "beginner", "intermediate", "advanced"):
        return str(explicit_stage)
    if difficulty == "foundation":
        return "beginner"
    if difficulty == "advanced":
        return "advanced"
    return "intermediate"


@router.get("/tracks")
async def list_tracks(
    cache: MemoryCacheBackend | RedisCacheBackend = Depends(get_cache),
) -> dict[str, object]:
    cache_key = "curriculum:tracks:v1"
    cached = await cache.get_json(cache_key)
    if cached is not None:
        return cached

    store = get_curriculum_store()
    tracks = [
        {
            "id": t["id"],
            "number": t["number"],
            "title": t["title"],
            "tagline": t["tagline"],
            "status": t["status"],
            "core_focus": t.get("core_focus", []),
            "primary_stack": t.get("primary_stack", []),
            "builds_on_tracks": t.get("builds_on_tracks", []),
            "projects": t.get("projects", []),
            "planned_projects": t.get("planned_projects", []),
        }
        for t in store.tracks.values()
    ]
    payload = {"tracks": tracks}
    await cache.set_json(cache_key, payload, ttl_seconds=_CURRICULUM_CACHE_TTL)
    return payload


@router.get("/tracks/{slug}")
async def get_track(
    slug: str,
    cache: MemoryCacheBackend | RedisCacheBackend = Depends(get_cache),
) -> dict[str, object]:
    cache_key = f"curriculum:track:{slug}:v1"
    cached = await cache.get_json(cache_key)
    if cached is not None:
        return cached

    store = get_curriculum_store()
    track = store.tracks.get(slug)
    if track is None:
        raise ApiError(404, "track_not_found", f"Track '{slug}' not found.")

    projects = []
    for pid in track.get("projects", []):
        proj = store.projects.get(str(pid))
        if proj is not None:
            projects.append(
                {
                    "id": proj["id"],
                    "track_id": proj["track_id"],
                    "title": proj["title"],
                    "difficulty": proj["difficulty"],
                    "stage": _resolve_stage(proj.get("difficulty"), proj.get("stage")),
                    "estimated_hours": proj["estimated_hours"],
                    "runtime_tier": proj["runtime_tier"],
                    "stack": proj.get("stack", []),
                    "builds_on": proj.get("builds_on", []),
                    "plain_english_summary": proj.get("plain_english_summary", ""),
                    "first_pass": proj.get("first_pass", ""),
                    "final_capstone": proj.get("final_capstone", ""),
                    "overview_md": proj.get("overview_md", ""),
                    "exercises": proj.get("exercises", []),
                }
            )

    payload = {"track": track, "projects": projects}
    await cache.set_json(cache_key, payload, ttl_seconds=_CURRICULUM_CACHE_TTL)
    return payload


@router.get("/exercises/{slug:path}")
async def get_exercise(
    slug: str,
    cache: MemoryCacheBackend | RedisCacheBackend = Depends(get_cache),
) -> dict[str, object]:
    store = get_curriculum_store()
    canonical_id = store.normalize_exercise_id(slug)
    if canonical_id is None:
        raise ApiError(404, "exercise_not_found", f"Exercise '{slug}' not found.")

    cache_key = f"curriculum:exercise:{canonical_id}:v1"
    cached = await cache.get_json(cache_key)
    if cached is not None:
        return cached

    ex = store.exercises[canonical_id]
    parent_proj = store.projects.get(str(ex.get("project_id", "")), {})
    ex_stage = _resolve_stage(
        parent_proj.get("difficulty"),
        ex.get("stage") or parent_proj.get("stage"),
    )
    concepts = []
    seen_sources: dict[str, dict[str, object]] = {}

    for cid in ex.get("concepts", []):
        concept = store.concepts.get(str(cid))
        if concept is not None:
            concepts.append(
                {
                    "id": concept["id"],
                    "title": concept["title"],
                    "definition": concept["definition"],
                    "layman_steps": concept.get("layman_steps", []),
                    "tags": concept.get("tags", []),
                    "sources": concept.get("enriched_sources", []),
                    "quiz": concept.get("quiz", []),
                }
            )
            for ref in concept.get("enriched_sources", []):
                sid = str(ref.get("source_id", ""))
                if sid and sid not in seen_sources and sid in store.sources:
                    seen_sources[sid] = store.sources[sid]

    exercise_meta = {
        "id": ex["id"],
        "slug": ex["slug"],
        "project_id": ex["project_id"],
        "track_id": ex.get("track_id"),
        "title": ex["title"],
        "order": ex["order"],
        "stage": ex_stage,
        "estimated_minutes": ex["estimated_minutes"],
        "runtime_tier": ex["runtime_tier"],
        "concepts": ex.get("concepts", []),
        "layman_steps": ex.get("layman_steps", []),
        "try_first": ex.get("try_first", []),
        "scope_guardrails": ex.get("scope_guardrails", []),
        "verification_spec": ex.get("verification_spec", {}),
        "prompt_md": ex.get("prompt_md", ""),
        "starter_file_names": ex.get("starter_files", []),
        "test_file_names": ex.get("test_files", []),
        "license": ex.get("license", "CC-BY-4.0"),
    }

    payload = {
        "exercise": exercise_meta,
        "concepts": concepts,
        "sources": list(seen_sources.values()),
        "starter_files": ex.get("starter_file_contents", {}),
        "test_files": ex.get("test_file_contents", {}),
    }
    await cache.set_json(cache_key, payload, ttl_seconds=_CURRICULUM_CACHE_TTL)
    return payload
