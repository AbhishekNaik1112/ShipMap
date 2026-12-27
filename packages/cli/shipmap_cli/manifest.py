"""Workspace manifest (.shipmap.json), receipt I/O, and deterministic test_suite_hash."""

from __future__ import annotations

import hashlib
import json
import os
import shutil
from datetime import datetime, timezone
from pathlib import Path, PurePosixPath, PureWindowsPath
from typing import Any

from shipmap_cli.config import scrub_value
from shipmap_cli.content import ExerciseInfo, ProjectInfo

MANIFEST_FILENAME = ".shipmap.json"
RECEIPT_FILENAME = ".shipmap-receipt.json"

_IGNORED_DIR_NAMES = {"__pycache__", ".pytest_cache"}
_IGNORED_FILE_SUFFIXES = {".pyc", ".pyo"}
_IGNORED_FILE_NAMES = {".DS_Store"}


class PathTraversalError(ValueError):
    """Raised when a relative file path attempts to escape its root directory."""


def utc_now_iso_z() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


def safe_resolve_relative(base_dir: Path, rel_path: str) -> Path:
    """Resolve a relative path strictly inside base_dir, rejecting traversal or absolute paths."""
    raw = rel_path.strip()
    if not raw:
        raise PathTraversalError("Empty relative file path is not allowed.")

    if raw.startswith(("/", "\\")):
        raise PathTraversalError(f"Absolute path is not allowed: {rel_path!r}")

    win_path = PureWindowsPath(raw)
    posix_path = PurePosixPath(raw.replace("\\", "/"))
    if win_path.drive or win_path.is_absolute() or posix_path.is_absolute():
        raise PathTraversalError(f"Absolute or drive-qualified path is not allowed: {rel_path!r}")

    parts = [part for part in raw.replace("\\", "/").split("/") if part]
    if not parts or any(part in ("..", ".") for part in parts):
        raise PathTraversalError(f"Path traversal segment is not allowed: {rel_path!r}")

    base_resolved = base_dir.resolve()
    candidate = (base_resolved / Path(*parts)).resolve()
    if candidate == base_resolved or not candidate.is_relative_to(base_resolved):
        raise PathTraversalError(f"Resolved path escapes root directory: {rel_path!r}")
    return candidate


def _is_ignored_test_path(path: Path, tests_dir: Path) -> bool:
    rel_parts = path.relative_to(tests_dir).parts
    if any(part in _IGNORED_DIR_NAMES for part in rel_parts[:-1]):
        return True
    if path.name in _IGNORED_FILE_NAMES or path.suffix.lower() in _IGNORED_FILE_SUFFIXES:
        return True
    return False


def compute_test_suite_hash(workspace_dir: Path) -> str:
    """Compute deterministic LF-normalized SHA-256 over sorted POSIX paths under tests/."""
    tests_dir = (workspace_dir / "tests").resolve()
    hasher = hashlib.sha256()

    if not tests_dir.is_dir():
        return hasher.hexdigest()

    files: list[tuple[str, Path]] = []
    for path in tests_dir.rglob("*"):
        if not path.is_file():
            continue
        if _is_ignored_test_path(path, tests_dir):
            continue
        rel_posix = f"tests/{path.relative_to(tests_dir).as_posix()}"
        files.append((rel_posix, path))

    files.sort(key=lambda item: item[0])
    for rel_posix, path in files:
        raw = path.read_bytes()
        if b"\x00" not in raw:
            raw = raw.replace(b"\r\n", b"\n")
        header = f"{rel_posix}\0{len(raw)}\0".encode("utf-8")
        hasher.update(header)
        hasher.update(raw)
        hasher.update(b"\n")

    return hasher.hexdigest()


def _discover_dir_relative_files(directory: Path) -> list[str]:
    if not directory.is_dir():
        return []
    rels: list[str] = []
    for path in sorted(directory.rglob("*")):
        if not path.is_file():
            continue
        if _is_ignored_test_path(path, directory):
            continue
        rels.append(path.relative_to(directory).as_posix())
    return rels


def _copy_declared_files(
    src_root: Path, dst_root: Path, declared_files: list[str]
) -> list[str]:
    files_to_copy = list(declared_files) if declared_files else _discover_dir_relative_files(src_root)
    copied: list[str] = []
    dst_root.mkdir(parents=True, exist_ok=True)
    for rel in files_to_copy:
        src_path = safe_resolve_relative(src_root, rel)
        if not src_path.is_file():
            raise FileNotFoundError(f"Expected exercise file missing: {src_path}")
        dst_path = safe_resolve_relative(dst_root, rel)
        dst_path.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(src_path, dst_path)
        copied.append(Path(rel).as_posix())
    return copied


def init_workspace(
    project: ProjectInfo,
    exercise: ExerciseInfo,
    *,
    target_dir: Path | None = None,
    force: bool = False,
) -> tuple[Path, dict[str, Any]]:
    """Copy starter and test files into a clean workspace and write .shipmap.json."""
    workspace_dir = (
        target_dir.expanduser().resolve()
        if target_dir is not None
        else (Path.cwd() / ".shipmap-workspaces" / project.id / exercise.slug).resolve()
    )

    if workspace_dir.exists() and any(workspace_dir.iterdir()) and not force:
        raise FileExistsError(
            f"Target workspace '{workspace_dir}' already exists and is not empty. Pass --force to overwrite."
        )

    starter_dst = workspace_dir / "starter"
    tests_dst = workspace_dir / "tests"

    if force:
        for sub in (starter_dst, tests_dst):
            if sub.exists():
                shutil.rmtree(sub)
        (workspace_dir / RECEIPT_FILENAME).unlink(missing_ok=True)

    workspace_dir.mkdir(parents=True, exist_ok=True)
    copied_starter: list[str] = []
    for rel_path in exercise.starter_files:
        content = exercise.starter_file_contents.get(rel_path, "")
        target = safe_resolve_relative(starter_dst, rel_path)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(content, encoding="utf-8")
        copied_starter.append(Path(rel_path).as_posix())

    copied_tests: list[str] = []
    for rel_path in exercise.test_files:
        content = exercise.test_file_contents.get(rel_path, "")
        target = safe_resolve_relative(tests_dst, rel_path)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(content, encoding="utf-8")
        copied_tests.append(Path(rel_path).as_posix())

    test_suite_hash = compute_test_suite_hash(workspace_dir)
    manifest: dict[str, Any] = {
        "schema_version": 1,
        "exercise_id": exercise.id,
        "project_id": project.id,
        "exercise_slug": exercise.slug,
        "track_id": project.track_id,
        "runtime_tier": exercise.runtime_tier,
        "verification_spec": exercise.verification_spec,
        "starter_files": copied_starter,
        "test_files": copied_tests,
        "test_suite_hash": test_suite_hash,
        "created_at": utc_now_iso_z(),
    }
    write_manifest(workspace_dir, manifest)
    return workspace_dir, manifest


def write_manifest(workspace_dir: Path, manifest: dict[str, Any]) -> Path:
    path = workspace_dir / MANIFEST_FILENAME
    _atomic_write_json(path, scrub_value(manifest))
    return path


def read_manifest(workspace_dir: Path) -> dict[str, Any]:
    path = workspace_dir / MANIFEST_FILENAME
    if not path.is_file():
        raise FileNotFoundError(
            f"Missing '{MANIFEST_FILENAME}' in '{workspace_dir}'. Run `shipmap init` first."
        )
    data = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(data, dict):
        raise ValueError(f"Invalid manifest JSON in '{path}'.")
    return data


def write_receipt(workspace_dir: Path, receipt: dict[str, Any]) -> Path:
    path = workspace_dir / RECEIPT_FILENAME
    _atomic_write_json(path, scrub_value(receipt))
    return path


def read_receipt(workspace_dir: Path) -> dict[str, Any]:
    path = workspace_dir / RECEIPT_FILENAME
    if not path.is_file():
        raise FileNotFoundError(
            f"Missing '{RECEIPT_FILENAME}' in '{workspace_dir}'. Run `shipmap verify` first or pass `--run`."
        )
    data = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(data, dict):
        raise ValueError(f"Invalid receipt JSON in '{path}'.")
    return data


def verify_test_suite_integrity(
    workspace_dir: Path, manifest: dict[str, Any]
) -> tuple[bool, str, str]:
    """Compare current tests/ SHA-256 against manifest test_suite_hash."""
    expected = str(manifest.get("test_suite_hash", "")).strip()
    actual = compute_test_suite_hash(workspace_dir)
    if not expected:
        return False, expected, actual
    return expected == actual, expected, actual


def _atomic_write_json(path: Path, payload: Any) -> None:
    tmp_path = path.with_name(f".{path.name}.tmp.{os.getpid()}")
    tmp_path.write_text(json.dumps(payload, indent=2) + "\n", encoding="utf-8")
    os.replace(tmp_path, path)
