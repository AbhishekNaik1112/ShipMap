"""API smoke contract assertions for HTTP status, headers, and typed JSON bodies."""

from __future__ import annotations

import json
from typing import Any


def assert_smoke_response(
    response: dict[str, Any],
    expected_status: int,
    required_fields: dict[str, type] | None = None,
    required_content_type: str = "application/json",
) -> dict[str, Any]:
    """Validate HTTP status, Content-Type header, JSON object body, and required field types."""
    raise NotImplementedError("Implement assert_smoke_response")


def run_smoke_suite(checks: list[dict[str, Any]]) -> dict[str, Any]:
    """Execute a list of named API smoke checks and return an aggregate summary."""
    raise NotImplementedError("Implement run_smoke_suite")
