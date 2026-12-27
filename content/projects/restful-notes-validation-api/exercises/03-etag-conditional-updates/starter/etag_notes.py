"""HTTP ETag generation and If-Match optimistic concurrency control for notes."""

from __future__ import annotations

import hashlib
import json
from typing import Any


def compute_etag(note: dict[str, Any]) -> str:
    """Return a deterministic quoted strong ETag for a note record."""
    raise NotImplementedError("Implement compute_etag")


class ConditionalNotesService:
    """Notes service enforcing If-None-Match caching and If-Match updates."""

    def __init__(self) -> None:
        self._notes: dict[str, dict[str, Any]] = {}
        self._seq = 0

    def create_note(self, title: str, body: str) -> tuple[int, dict[str, str], dict[str, Any]]:
        """Create a version-1 note and return (201, {'ETag': etag}, note)."""
        raise NotImplementedError("Implement ConditionalNotesService.create_note")

    def get_note(
        self, note_id: str, if_none_match: str | None = None
    ) -> tuple[int, dict[str, str], dict[str, Any] | None]:
        """Fetch note or return 304 Not Modified when If-None-Match matches."""
        raise NotImplementedError("Implement ConditionalNotesService.get_note")

    def patch_note(
        self,
        note_id: str,
        updates: dict[str, Any],
        if_match: str | None = None,
    ) -> tuple[int, dict[str, str], dict[str, Any]]:
        """Update note only when If-Match equals the current ETag."""
        raise NotImplementedError("Implement ConditionalNotesService.patch_note")
