"""Unit tests for RFC 9457 Problem Details and strict note payload validation."""

from __future__ import annotations

from notes_validation import problem_details, validate_create_note_payload


def test_problem_details_envelope_shape() -> None:
    env = problem_details(
        404,
        "Not Found",
        "Note note-99 does not exist.",
        error_type="https://api.example.com/problems/not-found",
    )
    assert env == {
        "type": "https://api.example.com/problems/not-found",
        "title": "Not Found",
        "status": 404,
        "detail": "Note note-99 does not exist.",
        "errors": [],
    }


def test_valid_payload_normalizes_whitespace_and_defaults() -> None:
    cleaned, err = validate_create_note_payload(
        {
            "title": "  RFC 9457 Notes  ",
            "body": "  Keep error payloads predictable. ",
            "url": " https://www.rfc-editor.org/rfc/rfc9457 ",
        }
    )
    assert err is None
    assert cleaned == {
        "title": "RFC 9457 Notes",
        "body": "Keep error payloads predictable.",
        "url": "https://www.rfc-editor.org/rfc/rfc9457",
        "tags": [],
    }


def test_invalid_payload_collects_all_field_errors_in_422_envelope() -> None:
    cleaned, err = validate_create_note_payload(
        {
            "title": "Hi",
            "body": "   ",
            "url": "ftp://invalid.example/path",
            "tags": ["ValidTag", "ok-tag"],
            "unexpected": True,
        }
    )
    assert cleaned is None
    assert err is not None
    assert err["status"] == 422
    assert err["type"] == "https://api.example.com/problems/validation-error"
    fields = {item["field"] for item in err["errors"]}
    assert {"title", "body", "url", "tags", "unexpected"}.issubset(fields)


def test_non_dict_payload_returns_422() -> None:
    cleaned, err = validate_create_note_payload(["not", "an", "object"])
    assert cleaned is None
    assert err is not None
    assert err["status"] == 422
    assert len(err["errors"]) == 1
