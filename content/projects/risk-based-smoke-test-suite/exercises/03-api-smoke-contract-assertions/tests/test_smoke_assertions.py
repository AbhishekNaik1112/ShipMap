"""Contract tests for API smoke contract assertions."""

from __future__ import annotations

import json

from smoke_assertions import assert_smoke_response, run_smoke_suite


def test_passes_valid_json_response_with_charset_header() -> None:
    resp = {
        "status_code": 200,
        "headers": {"Content-Type": "application/json; charset=utf-8"},
        "body": json.dumps({"ok": True, "count": 3, "items": ["a", "b", "c"]}),
    }
    res = assert_smoke_response(
        resp,
        expected_status=200,
        required_fields={"ok": bool, "count": int, "items": list},
    )
    assert res["passed"] is True
    assert res["violations"] == []
    assert res["parsed_body"]["count"] == 3


def test_catches_html_200_and_bool_int_confusion_and_missing_fields() -> None:
    html_200 = {
        "status_code": 200,
        "headers": {"content-type": "text/html"},
        "body": "<html>Login</html>",
    }
    r1 = assert_smoke_response(html_200, expected_status=200, required_fields={"items": list})
    assert r1["passed"] is False
    assert len(r1["violations"]) >= 2

    wrong_types = {
        "status_code": 201,
        "headers": {"CONTENT-TYPE": "application/json"},
        "body": json.dumps({"count": True}),
    }
    r2 = assert_smoke_response(
        wrong_types,
        expected_status=200,
        required_fields={"count": int, "id": str},
    )
    assert r2["passed"] is False
    assert any("status" in v.lower() for v in r2["violations"])
    assert any("count" in v for v in r2["violations"])
    assert any("id" in v for v in r2["violations"])


def test_run_smoke_suite_aggregates_endpoint_results() -> None:
    suite = run_smoke_suite(
        [
            {
                "name": "GET /health",
                "response": {
                    "status_code": 200,
                    "headers": {"Content-Type": "application/json"},
                    "body": '{"status": "ok"}',
                },
                "expected_status": 200,
                "required_fields": {"status": str},
            },
            {
                "name": "GET /items",
                "response": {
                    "status_code": 500,
                    "headers": {"Content-Type": "application/json"},
                    "body": '{"error": "db down"}',
                },
                "expected_status": 200,
                "required_fields": {"items": list},
            },
        ]
    )
    assert suite["passed"] is False
    assert suite["total"] == 2
    assert suite["failed"] == 1
    assert suite["results"][0]["passed"] is True
    assert suite["results"][1]["passed"] is False
