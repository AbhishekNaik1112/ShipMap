"""Pydantic v2 request and response schemas for ShipMap API."""

from __future__ import annotations

import re
from datetime import datetime
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

USERNAME_RE = re.compile(r"^[a-zA-Z0-9_-]{3,64}$")

ProgressStatus = Literal["not_started", "in_progress", "passed", "self_verified"]
FsrsStateLiteral = Literal["new", "learning", "review", "relearning"]
SandboxLanguage = Literal["python", "typescript", "sql"]


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    username: str
    github_username: str | None = None
    created_at: datetime
    updated_at: datetime


class RegisterIn(BaseModel):
    username: str = Field(min_length=3, max_length=64)
    password: str = Field(min_length=8, max_length=256)

    @field_validator("username")
    @classmethod
    def _validate_username(cls, value: str) -> str:
        trimmed = value.strip()
        if not USERNAME_RE.match(trimmed):
            raise ValueError(
                "Username must be 3-64 characters of letters, digits, underscores, or hyphens."
            )
        return trimmed


class LoginIn(BaseModel):
    username: str = Field(min_length=1, max_length=64)
    password: str = Field(min_length=1, max_length=256)


class AuthUserResponse(BaseModel):
    user: UserOut


class GithubOAuthStatusOut(BaseModel):
    configured: bool
    login_url: str | None = None


class WorkspaceUpsertIn(BaseModel):
    files: dict[str, str]
    active_file_path: str = Field(default="", max_length=255)
    updated_at: datetime | None = None
    base_updated_at: datetime | None = None


class WorkspaceOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    exercise_id: str
    files: dict[str, str]
    active_file_path: str
    updated_at: datetime


class WorkspaceSyncOut(BaseModel):
    workspace: WorkspaceOut
    applied: bool
    conflict: bool
    conflict_reason: str | None = None
    server_updated_at: datetime


class SnapshotCreateIn(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    files: dict[str, str]
    created_at: datetime | None = None
    client_snapshot_id: str | None = None


class SnapshotOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    exercise_id: str
    name: str
    files: dict[str, str]
    created_at: datetime


class SnapshotCreateOut(BaseModel):
    snapshot: SnapshotOut
    created: bool


class ProgressUpsertIn(BaseModel):
    status: ProgressStatus
    checked_rubric_indices: list[int] = Field(default_factory=list)
    last_duration_ms: int | None = Field(default=None, ge=0)
    updated_at: datetime | None = None


class ProgressOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str | None = None
    exercise_id: str
    status: ProgressStatus
    checked_rubric_indices: list[int]
    last_duration_ms: int | None = None
    completed_at: datetime | None = None
    updated_at: datetime


class ProgressSyncOut(BaseModel):
    progress: ProgressOut
    applied: bool
    conflict: bool


class NoteUpsertIn(BaseModel):
    project_id: str = Field(min_length=1, max_length=128)
    markdown: str = ""
    updated_at: datetime | None = None


class NoteOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str | None = None
    exercise_id: str
    project_id: str
    markdown: str
    linked_projects_array: list[str]
    updated_at: datetime


class NoteSyncOut(BaseModel):
    note: NoteOut
    applied: bool
    conflict: bool


class FsrsCardOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str | None = None
    quiz_item_id: str
    concept_id: str
    state: FsrsStateLiteral
    stability: float
    difficulty: float
    elapsed_days: int
    scheduled_days: int
    reps: int
    lapses: int
    last_review_at: datetime | None = None
    due_at: datetime
    updated_at: datetime


class FsrsCardSyncIn(BaseModel):
    quiz_item_id: str
    state: FsrsStateLiteral
    stability: float = Field(ge=0.0)
    difficulty: float = Field(ge=0.0, le=10.0)
    elapsed_days: int = Field(ge=0)
    scheduled_days: int = Field(ge=0)
    reps: int = Field(ge=0)
    lapses: int = Field(ge=0)
    last_review_at: datetime | None = None
    due_at: datetime
    updated_at: datetime


class FsrsSyncBatchIn(BaseModel):
    cards: list[FsrsCardSyncIn]


class FsrsSyncBatchOut(BaseModel):
    cards: list[FsrsCardOut]
    applied_count: int
    conflict_count: int


class FsrsSingleSyncOut(BaseModel):
    card: FsrsCardOut
    applied: bool
    conflict: bool


class ReviewRatingIn(BaseModel):
    rating: Literal[1, 2, 3, 4]


class ReviewPreviewOut(BaseModel):
    rating: int
    label: str
    state: FsrsStateLiteral
    scheduled_days: int
    due_at: datetime
    interval_label: str


class ReviewSubmitOut(BaseModel):
    card: FsrsCardOut
    previews: dict[str, ReviewPreviewOut]


class ReviewQueueItemOut(BaseModel):
    quiz_item_id: str
    concept_id: str
    concept_title: str
    tags: list[str]
    question: str
    expected_answer: str
    explanation: str
    common_misconception: str
    sources: list[dict[str, Any]]
    status: Literal["due", "new"]
    card: FsrsCardOut | None = None


class ReviewQueueOut(BaseModel):
    total_cards: int
    due_count: int
    new_count: int
    items: list[ReviewQueueItemOut]


class ExecuteRunIn(BaseModel):
    exercise_id: str = Field(min_length=1, max_length=128)
    files: dict[str, str]
    language: SandboxLanguage
    timeout_seconds: int = Field(default=10, ge=1, le=60)


class CliVerifyIn(BaseModel):
    receipt_id: str = Field(min_length=1, max_length=128)
    exercise_id: str = Field(min_length=1, max_length=128)
    passed: bool
    exit_code: int
    duration_ms: int | None = Field(default=None, ge=0)
    stdout_sha256: str = Field(min_length=64, max_length=64)
    verified_at: datetime
    signature: str = Field(min_length=1, max_length=128)


class CliSubmissionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    exercise_id: str
    receipt_id: str
    passed: bool
    duration_ms: int | None = None
    exit_code: int
    stdout_sha256: str
    verified_at: datetime
    created_at: datetime


class CliVerifyOut(BaseModel):
    submission: CliSubmissionOut
    progress: ProgressOut


class DiscussionCreateIn(BaseModel):
    title: str = Field(min_length=3, max_length=200)
    body: str = Field(min_length=5, max_length=10000)
    is_solution_showcase: bool = False


class DiscussionOut(BaseModel):
    id: str
    user_id: str
    author_username: str
    author_verified: bool
    exercise_slug: str
    title: str
    body: str
    is_solution_showcase: bool
    upvote_count: int
    viewer_has_upvoted: bool
    created_at: datetime
    updated_at: datetime


class DiscussionListOut(BaseModel):
    exercise_id: str
    discussions: list[DiscussionOut]


class DiscussionCreateOut(BaseModel):
    discussion: DiscussionOut


class DiscussionUpvoteOut(BaseModel):
    discussion: DiscussionOut
    upvoted: bool
