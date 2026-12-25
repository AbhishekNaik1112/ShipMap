"""Empirical challenger regression tests for ShipMap Phase 1."""

from __future__ import annotations

import os
import subprocess
import sys
from pathlib import Path

import pytest
import yaml

REPO_ROOT = Path(__file__).resolve().parent.parent
PROJECTS_DIR = REPO_ROOT / "content" / "projects"


def _iter_exercises() -> list[tuple[str, Path, str]]:
    items: list[tuple[str, Path, str]] = []
    for ex_yaml in sorted(PROJECTS_DIR.glob("*/exercises/*/exercise.yaml")):
        data = yaml.safe_load(ex_yaml.read_text(encoding="utf-8"))
        items.append((data["id"], ex_yaml.parent, data["verification_spec"]["command"]))
    return items


@pytest.mark.parametrize(
    ("exercise_id", "exercise_dir", "verify_cmd"),
    _iter_exercises(),
    ids=[item[0] for item in _iter_exercises()],
)
def test_exercise_starter_fails_deliberately_without_module_or_syntax_crash(
    exercise_id: str,
    exercise_dir: Path,
    verify_cmd: str,
) -> None:
    """Every exercise verification_spec.command must execute its tests and fail on the starter stub."""
    if verify_cmd.startswith("pytest "):
        test_targets = [tok for tok in verify_cmd.split()[1:] if not tok.startswith("-")]
        env = dict(os.environ)
        env["PYTHONPATH"] = str(exercise_dir / "starter")
        res = subprocess.run(
            [sys.executable, "-m", "pytest", *test_targets, "-v", "--tb=short"],
            cwd=exercise_dir,
            env=env,
            capture_output=True,
            text=True,
            check=False,
        )
        combined = f"{res.stdout}\n{res.stderr}"
        assert res.returncode == 1, f"{exercise_id} expected pytest failure (rc=1), got rc={res.returncode}:\n{combined}"
        assert "SyntaxError" not in combined, f"{exercise_id} raised SyntaxError:\n{combined}"
        assert "ImportError" not in combined and "ModuleNotFoundError" not in combined, (
            f"{exercise_id} raised import crash:\n{combined}"
        )
        assert "NotImplementedError" in combined, (
            f"{exercise_id} did not fail via starter NotImplementedError:\n{combined}"
        )
    elif verify_cmd.startswith("node --test "):
        res = subprocess.run(
            verify_cmd.split(),
            cwd=exercise_dir,
            capture_output=True,
            text=True,
            check=False,
        )
        combined = f"{res.stdout}\n{res.stderr}"
        assert res.returncode == 1, (
            f"{exercise_id} expected failing starter tests (rc=1), got rc={res.returncode}:\n{combined}"
        )
        assert "ERR_MODULE_NOT_FOUND" not in combined, (
            f"{exercise_id} crashed at ESM module resolution instead of running starter tests:\n{combined}"
        )
        assert "SyntaxError" not in combined, f"{exercise_id} raised SyntaxError:\n{combined}"
        assert "Implement " in combined, (
            f"{exercise_id} did not execute starter stub assertion failure:\n{combined}"
        )
    else:
        pytest.fail(f"Unsupported verification command in {exercise_id}: {verify_cmd}")
