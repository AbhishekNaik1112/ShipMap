"""OpenAPI 3.1 response contract & JSON Schema validator."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any


@dataclass(frozen=True)
class ContractCheckResult:
    ok: bool
    violations: list[str]


def validate_schema_value(
    value: Any,
    schema: dict[str, Any],
    components: dict[str, Any] | None = None,
    path: str = "$",
) -> list[str]:
    """Validate a decoded JSON value against a JSON Schema subset recursively."""
    raise NotImplementedError("Implement validate_schema_value")


def verify_response_contract(
    spec: dict[str, Any],
    *,
    method: str,
    path: str,
    status_code: int,
    content_type: str,
    body: Any,
) -> ContractCheckResult:
    """Verify an HTTP response status, media type, and body against an OpenAPI spec."""
    raise NotImplementedError("Implement verify_response_contract")
