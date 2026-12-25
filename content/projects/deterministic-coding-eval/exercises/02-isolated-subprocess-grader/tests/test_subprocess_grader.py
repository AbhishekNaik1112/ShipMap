"""Tests for isolated subprocess trial grader."""

from __future__ import annotations

import pytest

from subprocess_grader import grade_trial


def test_grader_classifies_pass_fail_timeout_and_scrubs_env(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("SHIPMAP_TEST_SECRET", "top-secret-token")

    ok = grade_trial(
        "def add(a, b):\n    return a + b\n",
        "assert add(2, 3) == 5\n",
        timeout_seconds=2.0,
    )
    assert ok.status == "passed"

    fail = grade_trial(
        "def add(a, b):\n    return a - b\n",
        "assert add(2, 3) == 5\n",
        timeout_seconds=2.0,
    )
    assert fail.status == "failed"

    hang = grade_trial(
        "def loop():\n    while True:\n        pass\n",
        "loop()\n",
        timeout_seconds=0.2,
    )
    assert hang.status == "timed_out"

    env_leak = grade_trial(
        "import os\n",
        "assert 'SHIPMAP_TEST_SECRET' not in os.environ\n",
        timeout_seconds=2.0,
    )
    assert env_leak.status == "passed"
