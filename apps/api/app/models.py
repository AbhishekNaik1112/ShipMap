"""SQLAlchemy 2.0 ORM models for ShipMap's 8-table schema."""

from __future__ import annotations

import uuid
from datetime import datetime

import sqlalchemy as sa
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base, UTCDateTime, utc_now


def _uuid_str() -> str:
    return str(uuid.uuid4())


class User(Base):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(sa.String(36), primary_key=True, default=_uuid_str)
    username: Mapped[str] = mapped_column(sa.String(64), unique=True, nullable=False, index=True)
    password_hash: Mapped[str | None] = mapped_column(sa.String(255), nullable=True)
    github_id: Mapped[str | None] = mapped_column(sa.String(64), unique=True, nullable=True)
    github_username: Mapped[str | None] = mapped_column(sa.String(64), nullable=True)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime(), nullable=False, default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(
        UTCDateTime(), nullable=False, default=utc_now, onupdate=utc_now
    )

    progress_items: Mapped[list[UserProgress]] = relationship(
        back_populates="user", cascade="all, delete-orphan", passive_deletes=True
    )
    workspaces: Mapped[list[UserWorkspace]] = relationship(
        back_populates="user", cascade="all, delete-orphan", passive_deletes=True
    )
    snapshots: Mapped[list[CodeSnapshot]] = relationship(
        back_populates="user", cascade="all, delete-orphan", passive_deletes=True
    )
    notes: Mapped[list[UserNote]] = relationship(
        back_populates="user", cascade="all, delete-orphan", passive_deletes=True
    )
    fsrs_cards: Mapped[list[FsrsReviewCard]] = relationship(
        back_populates="user", cascade="all, delete-orphan", passive_deletes=True
    )
    cli_submissions: Mapped[list[CliSubmission]] = relationship(
        back_populates="user", cascade="all, delete-orphan", passive_deletes=True
    )
    discussions: Mapped[list[Discussion]] = relationship(
        back_populates="user", cascade="all, delete-orphan", passive_deletes=True
    )


class UserProgress(Base):
    __tablename__ = "user_progress"
    __table_args__ = (
        sa.UniqueConstraint("user_id", "exercise_id", name="uq_user_progress_user_exercise"),
    )

    id: Mapped[str] = mapped_column(sa.String(36), primary_key=True, default=_uuid_str)
    user_id: Mapped[str] = mapped_column(
        sa.String(36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    exercise_id: Mapped[str] = mapped_column(sa.String(128), nullable=False)
    status: Mapped[str] = mapped_column(sa.String(32), nullable=False, default="not_started")
    checked_rubric_indices: Mapped[list[int]] = mapped_column(
        sa.JSON(), nullable=False, default=list
    )
    last_duration_ms: Mapped[int | None] = mapped_column(sa.Integer, nullable=True)
    completed_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime(), nullable=False, default=utc_now)

    user: Mapped[User] = relationship(back_populates="progress_items")


class UserWorkspace(Base):
    __tablename__ = "user_workspaces"
    __table_args__ = (
        sa.UniqueConstraint("user_id", "exercise_id", name="uq_user_workspaces_user_exercise"),
    )

    id: Mapped[str] = mapped_column(sa.String(36), primary_key=True, default=_uuid_str)
    user_id: Mapped[str] = mapped_column(
        sa.String(36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    exercise_id: Mapped[str] = mapped_column(sa.String(128), nullable=False)
    files: Mapped[dict[str, str]] = mapped_column(sa.JSON(), nullable=False, default=dict)
    active_file_path: Mapped[str] = mapped_column(sa.String(255), nullable=False, default="")
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime(), nullable=False, default=utc_now)

    user: Mapped[User] = relationship(back_populates="workspaces")


class CodeSnapshot(Base):
    __tablename__ = "code_snapshots"
    __table_args__ = (
        sa.Index("ix_code_snapshots_user_ex_created", "user_id", "exercise_id", "created_at"),
    )

    id: Mapped[str] = mapped_column(sa.String(36), primary_key=True, default=_uuid_str)
    user_id: Mapped[str] = mapped_column(
        sa.String(36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    exercise_id: Mapped[str] = mapped_column(sa.String(128), nullable=False, index=True)
    name: Mapped[str] = mapped_column(sa.String(120), nullable=False)
    files: Mapped[dict[str, str]] = mapped_column(sa.JSON(), nullable=False, default=dict)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime(), nullable=False, default=utc_now)

    user: Mapped[User] = relationship(back_populates="snapshots")


class UserNote(Base):
    __tablename__ = "user_notes"
    __table_args__ = (
        sa.UniqueConstraint("user_id", "exercise_id", name="uq_user_notes_user_exercise"),
    )

    id: Mapped[str] = mapped_column(sa.String(36), primary_key=True, default=_uuid_str)
    user_id: Mapped[str] = mapped_column(
        sa.String(36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    exercise_id: Mapped[str] = mapped_column(sa.String(128), nullable=False)
    project_id: Mapped[str] = mapped_column(sa.String(128), nullable=False, index=True)
    markdown: Mapped[str] = mapped_column(sa.Text, nullable=False, default="")
    linked_projects_array: Mapped[list[str]] = mapped_column(
        sa.JSON(), nullable=False, default=list
    )
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime(), nullable=False, default=utc_now)

    user: Mapped[User] = relationship(back_populates="notes")


class FsrsReviewCard(Base):
    __tablename__ = "fsrs_review_cards"
    __table_args__ = (
        sa.UniqueConstraint("user_id", "quiz_item_id", name="uq_fsrs_user_quiz_item"),
    )

    id: Mapped[str] = mapped_column(sa.String(36), primary_key=True, default=_uuid_str)
    user_id: Mapped[str] = mapped_column(
        sa.String(36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    quiz_item_id: Mapped[str] = mapped_column(sa.String(160), nullable=False, index=True)
    concept_id: Mapped[str] = mapped_column(sa.String(128), nullable=False, index=True)
    state: Mapped[str] = mapped_column(sa.String(20), nullable=False, default="new")
    stability: Mapped[float] = mapped_column(sa.Float, nullable=False, default=0.0)
    difficulty: Mapped[float] = mapped_column(sa.Float, nullable=False, default=0.0)
    elapsed_days: Mapped[int] = mapped_column(sa.Integer, nullable=False, default=0)
    scheduled_days: Mapped[int] = mapped_column(sa.Integer, nullable=False, default=0)
    reps: Mapped[int] = mapped_column(sa.Integer, nullable=False, default=0)
    lapses: Mapped[int] = mapped_column(sa.Integer, nullable=False, default=0)
    last_review_at: Mapped[datetime | None] = mapped_column(UTCDateTime(), nullable=True)
    due_at: Mapped[datetime] = mapped_column(UTCDateTime(), nullable=False, index=True)
    updated_at: Mapped[datetime] = mapped_column(UTCDateTime(), nullable=False, default=utc_now)

    user: Mapped[User] = relationship(back_populates="fsrs_cards")


class CliSubmission(Base):
    __tablename__ = "cli_submissions"

    id: Mapped[str] = mapped_column(sa.String(36), primary_key=True, default=_uuid_str)
    user_id: Mapped[str] = mapped_column(
        sa.String(36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    exercise_id: Mapped[str] = mapped_column(sa.String(128), nullable=False, index=True)
    receipt_id: Mapped[str] = mapped_column(sa.String(128), unique=True, nullable=False)
    passed: Mapped[bool] = mapped_column(sa.Boolean, nullable=False)
    duration_ms: Mapped[int | None] = mapped_column(sa.Integer, nullable=True)
    exit_code: Mapped[int] = mapped_column(sa.Integer, nullable=False)
    stdout_sha256: Mapped[str] = mapped_column(sa.String(64), nullable=False)
    signature: Mapped[str] = mapped_column(sa.String(128), nullable=False)
    verified_at: Mapped[datetime] = mapped_column(UTCDateTime(), nullable=False)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime(), nullable=False, default=utc_now)

    user: Mapped[User] = relationship(back_populates="cli_submissions")


class Discussion(Base):
    __tablename__ = "discussions"

    id: Mapped[str] = mapped_column(sa.String(36), primary_key=True, default=_uuid_str)
    user_id: Mapped[str] = mapped_column(
        sa.String(36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    exercise_slug: Mapped[str] = mapped_column(sa.String(128), nullable=False, index=True)
    title: Mapped[str] = mapped_column(sa.String(200), nullable=False)
    body: Mapped[str] = mapped_column(sa.Text, nullable=False)
    is_solution_showcase: Mapped[bool] = mapped_column(sa.Boolean, nullable=False, default=False)
    upvote_count: Mapped[int] = mapped_column(sa.Integer, nullable=False, default=0)
    upvoter_user_ids: Mapped[list[str]] = mapped_column(sa.JSON(), nullable=False, default=list)
    created_at: Mapped[datetime] = mapped_column(UTCDateTime(), nullable=False, default=utc_now)
    updated_at: Mapped[datetime] = mapped_column(
        UTCDateTime(), nullable=False, default=utc_now, onupdate=utc_now
    )

    user: Mapped[User] = relationship(back_populates="discussions")
