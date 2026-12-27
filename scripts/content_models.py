"""Pydantic v2 models for the ShipMap open-source curriculum schema."""

from __future__ import annotations

import re
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, HttpUrl, field_validator, model_validator

LicenseId = Literal["CC-BY-4.0"]
SourceType = Literal["book", "rfc", "official_doc", "paper", "codebase"]
RuntimeTier = Literal["wasm", "cloud_sandbox", "local_cli"]
TrackStatus = Literal["active", "metadata_only"]
ProjectDifficulty = Literal["foundation", "intermediate", "advanced"]
StageLevel = Literal["beginner", "intermediate", "advanced"]
VerificationMode = Literal["unit_tests", "contract_tests", "eval_harness", "cli_receipt"]

SLUG_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
EXERCISE_ID_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*/[a-z0-9]+(?:-[a-z0-9]+)*$")
TRACK_NUMBER_RE = re.compile(r"^0[0-9]$")


def is_valid_isbn(raw: str) -> bool:
    """Validate ISBN-10 or ISBN-13 checksum (ignoring hyphens and spaces)."""
    cleaned = re.sub(r"[\s-]+", "", raw.strip())
    if len(cleaned) == 10:
        if not re.fullmatch(r"\d{9}[\dXx]", cleaned):
            return False
        total = sum(
            (10 - idx) * (10 if ch in ("X", "x") else int(ch))
            for idx, ch in enumerate(cleaned)
        )
        return total % 11 == 0
    if len(cleaned) == 13:
        if not re.fullmatch(r"\d{13}", cleaned):
            return False
        total = sum(
            int(ch) * (1 if idx % 2 == 0 else 3)
            for idx, ch in enumerate(cleaned[:12])
        )
        check_digit = (10 - (total % 10)) % 10
        return check_digit == int(cleaned[12])
    return False


class SourceEntry(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(min_length=2)
    type: SourceType
    title: str = Field(min_length=2)
    authors: list[str] = Field(min_length=1)
    year: int = Field(ge=1960, le=2030)
    isbn: str | None = None
    publisher: str | None = None
    url: HttpUrl

    @field_validator("id")
    @classmethod
    def _validate_id(cls, value: str) -> str:
        if not SLUG_RE.match(value):
            raise ValueError(f"Source id '{value}' must be a lowercase kebab-case slug")
        return value

    @field_validator("authors")
    @classmethod
    def _validate_authors(cls, value: list[str]) -> list[str]:
        if any(not a.strip() for a in value):
            raise ValueError("Source authors cannot contain blank entries")
        return value

    @model_validator(mode="after")
    def _validate_book_isbn(self) -> SourceEntry:
        if self.type == "book":
            if not self.isbn or not is_valid_isbn(self.isbn):
                raise ValueError(
                    f"Book source '{self.id}' requires a valid ISBN-10 or ISBN-13 (got {self.isbn!r})"
                )
            if not self.publisher or not self.publisher.strip():
                raise ValueError(f"Book source '{self.id}' requires a publisher")
        elif self.isbn is not None and not is_valid_isbn(self.isbn):
            raise ValueError(f"Invalid ISBN on source '{self.id}': {self.isbn!r}")
        return self


class SourcesRegistry(BaseModel):
    model_config = ConfigDict(extra="forbid")

    license: LicenseId
    sources: list[SourceEntry] = Field(min_length=1)

    @model_validator(mode="after")
    def _validate_unique_ids(self) -> SourcesRegistry:
        seen: set[str] = set()
        for src in self.sources:
            if src.id in seen:
                raise ValueError(f"Duplicate source id '{src.id}' in sources registry")
            seen.add(src.id)
        return self


class ConceptSourceRef(BaseModel):
    model_config = ConfigDict(extra="forbid")

    source_id: str = Field(min_length=2)
    section: str = Field(min_length=2)
    url: HttpUrl | None = None


class QuizItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(min_length=3)
    question: str = Field(min_length=15)
    expected_answer: str = Field(min_length=15)
    explanation: str = Field(min_length=15)
    common_misconception: str = Field(min_length=15)

    @field_validator("id")
    @classmethod
    def _validate_id(cls, value: str) -> str:
        if not SLUG_RE.match(value):
            raise ValueError(f"Quiz item id '{value}' must be a lowercase kebab-case slug")
        return value


class LaymanStep(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str = Field(min_length=3, max_length=120)
    explanation: str = Field(min_length=20, max_length=650)
    analogy: str | None = Field(default=None, min_length=10, max_length=400)

    @field_validator("title", "explanation")
    @classmethod
    def _validate_non_blank(cls, value: str, info) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("LaymanStep title/explanation cannot be blank")
        if info.field_name == "title" and len(stripped) < 3:
            raise ValueError("LaymanStep title must be at least 3 characters")
        if info.field_name == "explanation" and len(stripped) < 20:
            raise ValueError("LaymanStep explanation must be at least 20 characters")
        return stripped

    @field_validator("analogy")
    @classmethod
    def _validate_analogy(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        if not stripped:
            return None
        if len(stripped) < 10:
            raise ValueError("LaymanStep analogy, when provided, must be at least 10 characters")
        return stripped


class Concept(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(min_length=2)
    title: str = Field(min_length=2)
    license: LicenseId
    definition: str = Field(min_length=40, max_length=650)
    layman_steps: list[LaymanStep] = Field(min_length=3, max_length=4)
    tags: list[str] = Field(min_length=1)
    sources: list[ConceptSourceRef] = Field(min_length=1)
    quiz: list[QuizItem] = Field(min_length=3, max_length=3)

    @field_validator("id")
    @classmethod
    def _validate_id(cls, value: str) -> str:
        if not SLUG_RE.match(value):
            raise ValueError(f"Concept id '{value}' must be a lowercase kebab-case slug")
        return value

    @field_validator("tags")
    @classmethod
    def _validate_tags(cls, value: list[str]) -> list[str]:
        if any(not t.strip() for t in value):
            raise ValueError("Concept tags cannot contain blank strings")
        return value

    @model_validator(mode="after")
    def _validate_quiz_ids(self) -> Concept:
        ids = [q.id for q in self.quiz]
        if len(set(ids)) != 3:
            raise ValueError(f"Concept '{self.id}' quiz items must have 3 unique IDs")
        return self

    @model_validator(mode="after")
    def _validate_layman_analogy(self) -> Concept:
        if not any(step.analogy for step in self.layman_steps):
            raise ValueError(
                f"Concept '{self.id}' must include an everyday analogy in at least one layman_step"
            )
        return self


class PlannedProject(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: str = Field(min_length=3)
    summary: str = Field(min_length=15)
    runtime_tier: RuntimeTier


class Track(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(min_length=3)
    number: str
    title: str = Field(min_length=3)
    tagline: str = Field(min_length=15)
    status: TrackStatus
    core_focus: list[str] = Field(min_length=1)
    primary_stack: list[str] = Field(min_length=1)
    builds_on_tracks: list[str] = Field(default_factory=list)
    projects: list[str] = Field(default_factory=list)
    planned_projects: list[PlannedProject] = Field(default_factory=list)
    license: LicenseId

    @field_validator("id")
    @classmethod
    def _validate_id(cls, value: str) -> str:
        if not SLUG_RE.match(value):
            raise ValueError(f"Track id '{value}' must be a lowercase kebab-case slug")
        return value

    @field_validator("number")
    @classmethod
    def _validate_number(cls, value: str) -> str:
        if not TRACK_NUMBER_RE.match(value):
            raise ValueError(f"Track number '{value}' must be between '00' and '09'")
        return value

    @model_validator(mode="after")
    def _validate_status_projects(self) -> Track:
        if self.status == "active":
            if not self.projects:
                raise ValueError(f"Active track '{self.id}' must list at least one project")
        else:
            if self.projects:
                raise ValueError(
                    f"Metadata-only track '{self.id}' must use 'planned_projects', not 'projects'"
                )
            if not self.planned_projects:
                raise ValueError(
                    f"Metadata-only track '{self.id}' must define 'planned_projects'"
                )
        if len(set(self.projects)) != len(self.projects):
            raise ValueError(f"Track '{self.id}' has duplicate project references")
        return self


class ReadAndInvestigateItem(BaseModel):
    model_config = ConfigDict(extra="forbid")

    repo: str = Field(min_length=3)
    url: HttpUrl
    target_paths: list[str] = Field(min_length=1)
    focus_question: str = Field(min_length=15)


class Project(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(min_length=2)
    track_id: str = Field(min_length=3)
    title: str = Field(min_length=3)
    difficulty: ProjectDifficulty
    stage: StageLevel
    estimated_hours: int = Field(gt=0)
    runtime_tier: RuntimeTier
    stack: list[str] = Field(min_length=1)
    builds_on: list[str] = Field(default_factory=list)
    plain_english_summary: str = Field(min_length=25, max_length=450)
    first_pass: str = Field(min_length=15)
    final_capstone: str = Field(min_length=15)
    read_and_investigate: list[ReadAndInvestigateItem] = Field(min_length=1)
    exercises: list[str] = Field(min_length=3)
    license: LicenseId

    @field_validator("plain_english_summary")
    @classmethod
    def _validate_plain_english_summary(cls, value: str) -> str:
        stripped = value.strip()
        if len(stripped) < 25:
            raise ValueError("Project plain_english_summary must be at least 25 characters")
        return stripped

    @field_validator("id")
    @classmethod
    def _validate_id(cls, value: str) -> str:
        if not SLUG_RE.match(value):
            raise ValueError(f"Project id '{value}' must be a lowercase kebab-case slug")
        return value

    @field_validator("exercises")
    @classmethod
    def _validate_exercises(cls, value: list[str]) -> list[str]:
        if len(set(value)) != len(value):
            raise ValueError("Project exercises list contains duplicates")
        return value


class VerificationSpec(BaseModel):
    model_config = ConfigDict(extra="forbid")

    mode: VerificationMode
    command: str = Field(min_length=3)
    rubric: list[str] = Field(min_length=1)


class Exercise(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str
    slug: str
    title: str = Field(min_length=3)
    order: int = Field(ge=1)
    stage: StageLevel
    estimated_minutes: int = Field(gt=0)
    runtime_tier: RuntimeTier
    concepts: list[str] = Field(min_length=3, max_length=5)
    layman_steps: list[LaymanStep] = Field(min_length=3, max_length=4)
    try_first: list[str] = Field(min_length=1, max_length=3)
    scope_guardrails: list[str] = Field(min_length=1)
    verification_spec: VerificationSpec
    starter_files: list[str] = Field(min_length=1)
    test_files: list[str] = Field(min_length=1)
    license: LicenseId

    @field_validator("id")
    @classmethod
    def _validate_id(cls, value: str) -> str:
        if not EXERCISE_ID_RE.match(value):
            raise ValueError(
                f"Exercise id '{value}' must match '<project-slug>/<exercise-slug>'"
            )
        return value

    @field_validator("slug")
    @classmethod
    def _validate_slug(cls, value: str) -> str:
        if not SLUG_RE.match(value):
            raise ValueError(f"Exercise slug '{value}' must be a lowercase kebab-case slug")
        return value

    @field_validator("concepts")
    @classmethod
    def _validate_concepts(cls, value: list[str]) -> list[str]:
        if len(set(value)) != len(value):
            raise ValueError("Exercise concepts list contains duplicate concept IDs")
        return value

    @model_validator(mode="after")
    def _validate_id_matches_slug(self) -> Exercise:
        if not self.id.endswith(f"/{self.slug}"):
            raise ValueError(
                f"Exercise id '{self.id}' must end with '/{self.slug}'"
            )
        return self
