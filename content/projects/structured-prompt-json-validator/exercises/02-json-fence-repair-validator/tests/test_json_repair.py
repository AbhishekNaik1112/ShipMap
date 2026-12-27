"""Unit tests for fenced JSON extraction and Pydantic validation diagnostics."""

from __future__ import annotations

from pydantic import Field

from json_repair import StrictPayloadModel, extract_json_block, validate_model_json


class TriageReport(StrictPayloadModel):
    component: str = Field(min_length=2)
    severity: int = Field(ge=1, le=5)
    summary: str = Field(min_length=5)


def test_extracts_fenced_and_prose_wrapped_json_with_braces_in_strings() -> None:
    fenced = 'Sure! Here is the report:\n```json\n{"component": "auth", "severity": 2, "summary": "Fixed } brace"}\n```\nHope that helps.'
    model, err = validate_model_json(fenced, TriageReport)
    assert err is None
    assert model is not None
    assert model.component == "auth"
    assert model.summary == "Fixed } brace"

    prose = 'Note {ignore me} before payload: {"component": "cache", "severity": 3, "summary": "TTL {drift}"} end.'
    block = extract_json_block(prose)
    assert block.startswith("{") and block.endswith("}")
    model2, err2 = validate_model_json(prose, TriageReport)
    assert err2 is None
    assert model2 is not None and model2.component == "cache"


def test_returns_actionable_field_feedback_on_schema_and_extra_errors() -> None:
    bad_schema = '{"component": "db", "severity": 9, "summary": "Timeout", "hallucinated": true}'
    model, err = validate_model_json(bad_schema, TriageReport)
    assert model is None
    assert err is not None
    assert "severity" in err
    assert "hallucinated" in err


def test_returns_parse_feedback_when_no_valid_json_exists() -> None:
    model, err = validate_model_json("Sorry, I could not complete that request.", TriageReport)
    assert model is None
    assert err is not None
    assert "JSON parse error" in err
