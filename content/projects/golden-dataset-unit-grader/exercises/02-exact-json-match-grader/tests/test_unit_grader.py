"""Contract tests for exact text and structural JSON unit grader."""

from __future__ import annotations

import pytest

from unit_grader import grade_case, normalize_text, strict_equal


def test_normalize_text_and_text_mode_grading() -> None:
    assert normalize_text("  line1\r\nline2 \n ") == "line1\nline2"

    case = {"case_id": "t-1", "mode": "text", "expected": "hello\nworld"}
    assert grade_case(case, "  hello\r\nworld\n") == {
        "case_id": "t-1",
        "passed": True,
        "reason": "match",
    }

    fail = grade_case(case, "hello\nplanet")
    assert fail["passed"] is False
    assert fail["reason"] == "text_mismatch"


def test_json_mode_ignores_key_order_and_whitespace() -> None:
    case = {
        "case_id": "j-1",
        "mode": "json",
        "expected": {"status": "ok", "items": [1, 2]},
    }
    res = grade_case(case, '{\n  "items": [1, 2],\n  "status": "ok"\n}')
    assert res == {"case_id": "j-1", "passed": True, "reason": "match"}


def test_strict_equal_distinguishes_bool_from_int_recursively() -> None:
    assert strict_equal(True, 1) is False
    assert strict_equal(False, 0) is False
    assert strict_equal({"flags": [1, 0]}, {"flags": [True, False]}) is False
    assert strict_equal({"flags": [True, 0]}, {"flags": [True, 0]}) is True

    case = {"case_id": "j-2", "mode": "json", "expected": {"count": 1}}
    fail = grade_case(case, '{"count": true}')
    assert fail["passed"] is False
    assert fail["reason"] == "json_mismatch"


def test_invalid_json_and_unsupported_mode() -> None:
    case = {"case_id": "j-3", "mode": "json", "expected": {"ok": True}}
    invalid = grade_case(case, "{broken")
    assert invalid["passed"] is False
    assert invalid["reason"] == "invalid_json"

    with pytest.raises(ValueError):
        grade_case({"case_id": "bad", "mode": "yaml", "expected": "x"}, "x")
