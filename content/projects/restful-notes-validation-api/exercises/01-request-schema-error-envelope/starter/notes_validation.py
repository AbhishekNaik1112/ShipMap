"""RFC 9457 Problem Details builder and strict note payload validator."""

from __future__ import annotations

import re
from typing import Any

ALLOWED_KEYS = frozenset({"title", "body", "url", "tags"})
TAG_RE = re.compile(r"^[a-z0-9-]+$")


def problem_details(
    status: int,
    title: str,
    detail: str,
    *,
    error_type: str = "about:blank",
    errors: list[dict[str, str]] | None = None,
) -> dict[str, Any]:
    """Build an RFC 9457 Problem Details dictionary."""
    raise NotImplementedError("Implement problem_details")


def validate_create_note_payload(
    payload: Any,
) -> tuple[dict[str, Any] | None, dict[str, Any] | None]:
    """Validate and normalize a create-note request payload."""
    raise NotImplementedError("Implement validate_create_note_payload")
