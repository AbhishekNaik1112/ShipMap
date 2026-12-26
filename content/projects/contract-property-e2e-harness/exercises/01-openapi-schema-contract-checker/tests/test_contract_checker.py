"""Tests for OpenAPI 3.1 schema contract checker."""

from __future__ import annotations

from contract_checker import validate_schema_value, verify_response_contract

SAMPLE_SPEC = {
    "openapi": "3.1.0",
    "components": {
        "schemas": {
            "Issue": {
                "type": "object",
                "required": ["id", "title", "priority"],
                "additionalProperties": False,
                "properties": {
                    "id": {"type": "string", "minLength": 2},
                    "title": {"type": "string", "minLength": 3, "maxLength": 80},
                    "priority": {"type": "integer", "minimum": 1, "maximum": 5},
                    "status": {"type": "string", "enum": ["open", "closed"]},
                },
            }
        }
    },
    "paths": {
        "/issues": {
            "get": {
                "responses": {
                    "200": {
                        "content": {
                            "application/json": {
                                "schema": {
                                    "type": "array",
                                    "minItems": 0,
                                    "items": {"$ref": "#/components/schemas/Issue"},
                                }
                            }
                        }
                    }
                }
            }
        }
    },
}


def test_valid_openapi_response_passes_with_charset_param() -> None:
    res = verify_response_contract(
        SAMPLE_SPEC,
        method="GET",
        path="/issues",
        status_code=200,
        content_type="application/json; charset=utf-8",
        body=[{"id": "i1", "title": "Fix login redirect", "priority": 2, "status": "open"}],
    )
    assert res.ok is True
    assert res.violations == []


def test_contract_catches_additional_properties_and_bool_as_int() -> None:
    res = verify_response_contract(
        SAMPLE_SPEC,
        method="GET",
        path="/issues",
        status_code=200,
        content_type="application/json",
        body=[{"id": "i1", "title": "Ok title", "priority": True, "secret_hash": "leak"}],
    )
    assert res.ok is False
    joined = "\n".join(res.violations)
    assert "priority" in joined
    assert "secret_hash" in joined


def test_contract_catches_media_type_and_status_drift() -> None:
    bad_media = verify_response_contract(
        SAMPLE_SPEC,
        method="GET",
        path="/issues",
        status_code=200,
        content_type="text/html",
        body="<html>Error</html>",
    )
    assert bad_media.ok is False

    bad_status = verify_response_contract(
        SAMPLE_SPEC,
        method="GET",
        path="/issues",
        status_code=500,
        content_type="application/json",
        body={"error": "boom"},
    )
    assert bad_status.ok is False
    assert validate_schema_value(10, {"type": "integer", "maximum": 5})
