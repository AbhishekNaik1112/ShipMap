"""Tests for strict structured output extraction and retry repair."""

from __future__ import annotations

import pytest
from pydantic import Field

from schema_extractor import ExtractionFailedError, StrictBaseModel, extract_structured


class IncidentSummary(StrictBaseModel):
    service: str
    severity: int = Field(ge=1, le=5)
    root_cause: str


def test_repairs_fenced_invalid_output_with_error_feedback() -> None:
    seen_messages: list[list[dict[str, str]]] = []
    replies = iter([
        '```json\n{"service": "auth", "severity": 9, "unknown": true}\n```',
        '{"service": "auth", "severity": 2, "root_cause": "Expired TLS cert"}',
    ])

    def fake_llm(messages: list[dict[str, str]]) -> str:
        seen_messages.append(list(messages))
        return next(replies)

    result = extract_structured(fake_llm, "Summarize incident", IncidentSummary, max_retries=2)
    assert result.service == "auth"
    assert result.severity == 2
    assert len(seen_messages) == 2
    assert "severity" in seen_messages[1][-1]["content"]


def test_exhausted_retries_raises_extraction_failed() -> None:
    def always_bad(_messages: list[dict[str, str]]) -> str:
        return "not valid json"

    with pytest.raises(ExtractionFailedError):
        extract_structured(always_bad, "Summarize", IncidentSummary, max_retries=1)
