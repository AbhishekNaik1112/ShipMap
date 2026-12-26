"""Initial 8-table schema for ShipMap Phase 3.

Revision ID: 0001_initial_schema
Revises:
Create Date: 2026-12-26 00:00:00+00:00
"""

from __future__ import annotations

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0001_initial_schema"
down_revision: Union[str, Sequence[str], None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "users",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("username", sa.String(length=64), nullable=False),
        sa.Column("password_hash", sa.String(length=255), nullable=True),
        sa.Column("github_id", sa.String(length=64), nullable=True),
        sa.Column("github_username", sa.String(length=64), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("github_id"),
    )
    op.create_index("ix_users_username", "users", ["username"], unique=True)

    op.create_table(
        "user_progress",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("user_id", sa.String(length=36), nullable=False),
        sa.Column("exercise_id", sa.String(length=128), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("checked_rubric_indices", sa.JSON(), nullable=False),
        sa.Column("last_duration_ms", sa.Integer(), nullable=True),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("user_id", "exercise_id", name="uq_user_progress_user_exercise"),
    )
    op.create_index("ix_user_progress_user_id", "user_progress", ["user_id"], unique=False)

    op.create_table(
        "user_workspaces",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("user_id", sa.String(length=36), nullable=False),
        sa.Column("exercise_id", sa.String(length=128), nullable=False),
        sa.Column("files", sa.JSON(), nullable=False),
        sa.Column("active_file_path", sa.String(length=255), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("user_id", "exercise_id", name="uq_user_workspaces_user_exercise"),
    )
    op.create_index("ix_user_workspaces_user_id", "user_workspaces", ["user_id"], unique=False)

    op.create_table(
        "code_snapshots",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("user_id", sa.String(length=36), nullable=False),
        sa.Column("exercise_id", sa.String(length=128), nullable=False),
        sa.Column("name", sa.String(length=120), nullable=False),
        sa.Column("files", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_code_snapshots_user_id", "code_snapshots", ["user_id"], unique=False)
    op.create_index("ix_code_snapshots_exercise_id", "code_snapshots", ["exercise_id"], unique=False)
    op.create_index(
        "ix_code_snapshots_user_ex_created",
        "code_snapshots",
        ["user_id", "exercise_id", "created_at"],
        unique=False,
    )

    op.create_table(
        "user_notes",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("user_id", sa.String(length=36), nullable=False),
        sa.Column("exercise_id", sa.String(length=128), nullable=False),
        sa.Column("project_id", sa.String(length=128), nullable=False),
        sa.Column("markdown", sa.Text(), nullable=False),
        sa.Column("linked_projects_array", sa.JSON(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("user_id", "exercise_id", name="uq_user_notes_user_exercise"),
    )
    op.create_index("ix_user_notes_user_id", "user_notes", ["user_id"], unique=False)
    op.create_index("ix_user_notes_project_id", "user_notes", ["project_id"], unique=False)

    op.create_table(
        "fsrs_review_cards",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("user_id", sa.String(length=36), nullable=False),
        sa.Column("quiz_item_id", sa.String(length=160), nullable=False),
        sa.Column("concept_id", sa.String(length=128), nullable=False),
        sa.Column("state", sa.String(length=20), nullable=False),
        sa.Column("stability", sa.Float(), nullable=False),
        sa.Column("difficulty", sa.Float(), nullable=False),
        sa.Column("elapsed_days", sa.Integer(), nullable=False),
        sa.Column("scheduled_days", sa.Integer(), nullable=False),
        sa.Column("reps", sa.Integer(), nullable=False),
        sa.Column("lapses", sa.Integer(), nullable=False),
        sa.Column("last_review_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("due_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("user_id", "quiz_item_id", name="uq_fsrs_user_quiz_item"),
    )
    op.create_index("ix_fsrs_review_cards_user_id", "fsrs_review_cards", ["user_id"], unique=False)
    op.create_index(
        "ix_fsrs_review_cards_quiz_item_id", "fsrs_review_cards", ["quiz_item_id"], unique=False
    )
    op.create_index(
        "ix_fsrs_review_cards_concept_id", "fsrs_review_cards", ["concept_id"], unique=False
    )
    op.create_index("ix_fsrs_review_cards_due_at", "fsrs_review_cards", ["due_at"], unique=False)

    op.create_table(
        "cli_submissions",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("user_id", sa.String(length=36), nullable=False),
        sa.Column("exercise_id", sa.String(length=128), nullable=False),
        sa.Column("receipt_id", sa.String(length=128), nullable=False),
        sa.Column("passed", sa.Boolean(), nullable=False),
        sa.Column("duration_ms", sa.Integer(), nullable=True),
        sa.Column("exit_code", sa.Integer(), nullable=False),
        sa.Column("stdout_sha256", sa.String(length=64), nullable=False),
        sa.Column("signature", sa.String(length=128), nullable=False),
        sa.Column("verified_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("receipt_id"),
    )
    op.create_index("ix_cli_submissions_user_id", "cli_submissions", ["user_id"], unique=False)
    op.create_index(
        "ix_cli_submissions_exercise_id", "cli_submissions", ["exercise_id"], unique=False
    )

    op.create_table(
        "discussions",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("user_id", sa.String(length=36), nullable=False),
        sa.Column("exercise_slug", sa.String(length=128), nullable=False),
        sa.Column("title", sa.String(length=200), nullable=False),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("is_solution_showcase", sa.Boolean(), nullable=False),
        sa.Column("upvote_count", sa.Integer(), nullable=False),
        sa.Column("upvoter_user_ids", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_discussions_user_id", "discussions", ["user_id"], unique=False)
    op.create_index(
        "ix_discussions_exercise_slug", "discussions", ["exercise_slug"], unique=False
    )


def downgrade() -> None:
    op.drop_index("ix_discussions_exercise_slug", table_name="discussions")
    op.drop_index("ix_discussions_user_id", table_name="discussions")
    op.drop_table("discussions")

    op.drop_index("ix_cli_submissions_exercise_id", table_name="cli_submissions")
    op.drop_index("ix_cli_submissions_user_id", table_name="cli_submissions")
    op.drop_table("cli_submissions")

    op.drop_index("ix_fsrs_review_cards_due_at", table_name="fsrs_review_cards")
    op.drop_index("ix_fsrs_review_cards_concept_id", table_name="fsrs_review_cards")
    op.drop_index("ix_fsrs_review_cards_quiz_item_id", table_name="fsrs_review_cards")
    op.drop_index("ix_fsrs_review_cards_user_id", table_name="fsrs_review_cards")
    op.drop_table("fsrs_review_cards")

    op.drop_index("ix_user_notes_project_id", table_name="user_notes")
    op.drop_index("ix_user_notes_user_id", table_name="user_notes")
    op.drop_table("user_notes")

    op.drop_index("ix_code_snapshots_user_ex_created", table_name="code_snapshots")
    op.drop_index("ix_code_snapshots_exercise_id", table_name="code_snapshots")
    op.drop_index("ix_code_snapshots_user_id", table_name="code_snapshots")
    op.drop_table("code_snapshots")

    op.drop_index("ix_user_workspaces_user_id", table_name="user_workspaces")
    op.drop_table("user_workspaces")

    op.drop_index("ix_user_progress_user_id", table_name="user_progress")
    op.drop_table("user_progress")

    op.drop_index("ix_users_username", table_name="users")
    op.drop_table("users")
