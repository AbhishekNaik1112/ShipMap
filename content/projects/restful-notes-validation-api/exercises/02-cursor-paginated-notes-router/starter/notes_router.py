"""Cursor-based keyset pagination for notes API."""

from __future__ import annotations

import base64
import json
from typing import Any


def encode_cursor(created_at: int, note_id: str) -> str:
    """Encode a (created_at, note_id) sort key into an opaque base64url cursor."""
    raise NotImplementedError("Implement encode_cursor")


def decode_cursor(token: str) -> tuple[int, str]:
    """Decode and validate a cursor token into (created_at, note_id)."""
    raise NotImplementedError("Implement decode_cursor")


class NotesStore:
    """In-memory notes collection supporting validated creation and cursor pagination."""

    def __init__(self) -> None:
        self._notes: list[dict[str, Any]] = []
        self._seq = 0

    def create_note(
        self, payload: dict[str, Any], created_at: int
    ) -> tuple[int, dict[str, Any]]:
        """Create a validated note record and return (status_code, body)."""
        raise NotImplementedError("Implement NotesStore.create_note")

    def list_notes(
        self,
        *,
        limit: int = 10,
        cursor: str | None = None,
        tag: str | None = None,
    ) -> tuple[int, dict[str, Any]]:
        """Return deterministically cursor-paginated notes and (status_code, body)."""
        raise NotImplementedError("Implement NotesStore.list_notes")
