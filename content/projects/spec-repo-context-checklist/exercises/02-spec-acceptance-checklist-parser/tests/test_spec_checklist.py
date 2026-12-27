"""Contract tests for Markdown spec acceptance checklist parser."""

from __future__ import annotations

import pytest

from spec_checklist import evaluate_checklist_coverage, parse_spec_markdown

VALID_SPEC = """# Feature Spec: Cache TTL

## Target Files
- `src/cache.py`
* `tests/test_cache.py`

## Invariants
- Expired keys return None on get().
- Evictions never drop active non-expired keys prematurely.

## Verification
- `pytest tests/test_cache.py -v`
- `python scripts/lint.py`
"""


def test_parses_valid_spec_sections_and_strips_backticks() -> None:
    parsed = parse_spec_markdown(VALID_SPEC)
    assert parsed["target_files"] == ["src/cache.py", "tests/test_cache.py"]
    assert parsed["invariants"] == [
        "Expired keys return None on get().",
        "Evictions never drop active non-expired keys prematurely.",
    ]
    assert parsed["verification_commands"] == [
        "pytest tests/test_cache.py -v",
        "python scripts/lint.py",
    ]


@pytest.mark.parametrize(
    "bad_spec",
    [
        "",
        "## Target Files\n- a.py\n## Invariants\n- ok\n",
        "## Target Files\n## Invariants\n- ok\n## Verification\n- pytest\n",
        "## Target Files\n- ../secret.py\n## Invariants\n- ok\n## Verification\n- pytest\n",
        "## Target Files\n- /etc/passwd\n## Invariants\n- ok\n## Verification\n- pytest\n",
    ],
)
def test_rejects_missing_sections_or_unsafe_paths(bad_spec: str) -> None:
    with pytest.raises(ValueError):
        parse_spec_markdown(bad_spec)


def test_evaluate_checklist_coverage_reports_pass_missing_and_failed() -> None:
    spec = parse_spec_markdown(VALID_SPEC)

    all_ok = evaluate_checklist_coverage(
        spec,
        {"pytest tests/test_cache.py -v": 0, "python scripts/lint.py": 0},
    )
    assert all_ok == {
        "passed": True,
        "total_checks": 2,
        "passed_checks": 2,
        "missing_commands": [],
        "failed_commands": [],
    }

    partial = evaluate_checklist_coverage(
        spec,
        {"pytest tests/test_cache.py -v": 1},
    )
    assert partial["passed"] is False
    assert partial["total_checks"] == 2
    assert partial["passed_checks"] == 0
    assert partial["missing_commands"] == ["python scripts/lint.py"]
    assert partial["failed_commands"] == ["pytest tests/test_cache.py -v"]
