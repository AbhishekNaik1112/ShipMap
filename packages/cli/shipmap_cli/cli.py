"""Argparse CLI entrypoint for shipmap-cli."""

from __future__ import annotations

import argparse
import hashlib
import json
import os
import sys
import uuid
from pathlib import Path
from typing import Any

from shipmap_cli import __version__
from shipmap_cli.config import (
    normalize_session_cookie,
    resolve_api_url,
    resolve_cli_secret,
    resolve_content_dir,
    scrub_value,
)
from shipmap_cli.content import ContentCatalog
from shipmap_cli.manifest import (
    RECEIPT_FILENAME,
    init_workspace,
    read_manifest,
    read_receipt,
    utc_now_iso_z,
    verify_test_suite_integrity,
    write_receipt,
)
from shipmap_cli.runners import select_adapter
from shipmap_cli.signing import CliSubmissionError, build_verify_payload, submit_receipt


def _print_json(data: Any) -> None:
    print(json.dumps(scrub_value(data), indent=2))


def _print_error(message: str, *, as_json: bool = False, extra: dict[str, Any] | None = None) -> None:
    if as_json:
        payload: dict[str, Any] = {"error": message}
        if extra:
            payload.update(extra)
        print(json.dumps(scrub_value(payload), indent=2))
    else:
        print(f"error: {message}", file=sys.stderr)


def _cmd_list(args: argparse.Namespace) -> int:
    try:
        content_dir = resolve_content_dir(args.content_dir)
        catalog = ContentCatalog(content_dir)
        entries = catalog.list_catalog(
            track=args.track,
            tier=args.tier,
            include_inactive=args.all,
        )
    except (FileNotFoundError, ValueError) as exc:
        _print_error(str(exc), as_json=args.json)
        return 1

    if args.json:
        _print_json({"content_dir": str(content_dir), "tracks": entries})
        return 0

    if not entries:
        print("No matching active tracks/exercises found.")
        return 0

    for track in entries:
        print(f"[{track['number']}] {track['id']} - {track['title']} ({track['status']})")
        if not track["projects"]:
            print("  (no active projects)")
            continue
        for proj in track["projects"]:
            print(f"  {proj['id']} ({proj['difficulty']}, tier={proj['runtime_tier']}) - {proj['title']}")
            for ex in proj["exercises"]:
                print(
                    f"    {ex['order']}. {ex['id']} [{ex['runtime_tier']}] -> {ex['command']}"
                )
    return 0


def _cmd_init(args: argparse.Namespace) -> int:
    try:
        content_dir = resolve_content_dir(args.content_dir)
        catalog = ContentCatalog(content_dir)
        _track, project, exercise = catalog.resolve_exercise(args.project, args.exercise)
        target_dir = Path(args.dir) if args.dir else None
        workspace_dir, manifest = init_workspace(
            project,
            exercise,
            target_dir=target_dir,
            force=args.force,
        )
    except (FileNotFoundError, FileExistsError, ValueError) as exc:
        _print_error(str(exc))
        return 1

    print(f"Initialized workspace: {workspace_dir}")
    print(f"Exercise: {manifest['exercise_id']} (tier={manifest['runtime_tier']})")
    print(f"Test suite SHA-256: {manifest['test_suite_hash']}")
    print("Next steps:")
    print(f"  shipmap verify \"{workspace_dir}\"")
    print(f"  shipmap submit \"{workspace_dir}\" --api-url http://localhost:8000 --dry-run")
    return 0


def _run_verification(
    workspace_dir: Path, timeout_s: int
) -> tuple[int, dict[str, Any]]:
    manifest = read_manifest(workspace_dir)
    exercise_id = str(manifest.get("exercise_id", ""))
    spec = manifest.get("verification_spec")
    if not isinstance(spec, dict) or not str(spec.get("command", "")).strip():
        raise ValueError("Manifest missing valid verification_spec.command.")

    command = str(spec["command"]).strip()
    mode = str(spec.get("mode", "unit_tests")).strip()

    is_clean, expected_hash, actual_hash = verify_test_suite_integrity(workspace_dir, manifest)
    if not is_clean:
        tamper_report: dict[str, Any] = {
            "receipt_id": str(uuid.uuid4()),
            "exercise_id": exercise_id,
            "runner": "tamper_guard",
            "command": command,
            "test_suite_hash": actual_hash,
            "expected_test_suite_hash": expected_hash,
            "tamper_detected": True,
            "passed": False,
            "exit_code": 2,
            "passed_count": 0,
            "failed_count": 0,
            "total_count": 0,
            "duration_ms": 0,
            "metrics": {},
            "stdout_sha256": hashlib.sha256(b"").hexdigest(),
            "verified_at": utc_now_iso_z(),
            "error": (
                "Official test suite integrity check failed: tests/ files differ from "
                "manifest test_suite_hash."
            ),
        }
        return 2, tamper_report

    adapter = select_adapter(command, mode)
    result = adapter.run(workspace_dir, command, timeout_s)
    stdout_sha256 = hashlib.sha256(result.stdout.encode("utf-8")).hexdigest()

    report: dict[str, Any] = {
        "receipt_id": str(uuid.uuid4()),
        "exercise_id": exercise_id,
        "runner": result.runner,
        "command": result.command,
        "test_suite_hash": actual_hash,
        "tamper_detected": False,
        "passed": result.passed,
        "exit_code": result.exit_code,
        "passed_count": result.passed_count,
        "failed_count": result.failed_count,
        "total_count": result.total_count,
        "duration_ms": result.duration_ms,
        "metrics": scrub_value(result.metrics),
        "stdout_sha256": stdout_sha256,
        "verified_at": utc_now_iso_z(),
    }
    write_receipt(workspace_dir, report)
    return (0 if result.passed else 1), report


def _render_verify_report(report: dict[str, Any], output_format: str) -> None:
    if output_format == "text":
        status = "TAMPER_DETECTED" if report.get("tamper_detected") else ("PASSED" if report.get("passed") else "FAILED")
        print(
            f"[{status}] {report.get('exercise_id')} "
            f"({report.get('passed_count', 0)}/{report.get('total_count', 0)} passed, "
            f"{report.get('duration_ms', 0)}ms, runner={report.get('runner')})"
        )
        if report.get("error"):
            print(f"Error: {report['error']}", file=sys.stderr)
    else:
        _print_json(report)


def _cmd_verify(args: argparse.Namespace) -> int:
    workspace_dir = Path(args.workspace_dir).expanduser().resolve()
    output_format = args.format
    try:
        rc, report = _run_verification(workspace_dir, args.timeout)
    except (FileNotFoundError, ValueError) as exc:
        _print_error(str(exc), as_json=(output_format == "json"))
        return 1

    _render_verify_report(report, output_format)
    return rc


def _cmd_submit(args: argparse.Namespace) -> int:
    workspace_dir = Path(args.workspace_dir).expanduser().resolve()
    api_url = resolve_api_url(args.api_url)
    secret = resolve_cli_secret(args.secret)

    try:
        manifest = read_manifest(workspace_dir)
    except (FileNotFoundError, ValueError) as exc:
        _print_error(str(exc), as_json=True)
        return 1

    if args.run:
        try:
            rc, report = _run_verification(workspace_dir, args.timeout)
        except (FileNotFoundError, ValueError) as exc:
            _print_error(str(exc), as_json=True)
            return 1
        if rc != 0:
            _print_json(report)
            return rc
        receipt = report
    else:
        try:
            receipt = read_receipt(workspace_dir)
        except (FileNotFoundError, ValueError) as exc:
            _print_error(str(exc), as_json=True)
            return 1

    # Mandatory post-verify tamper check before signing or network submission
    is_clean, expected_hash, actual_hash = verify_test_suite_integrity(workspace_dir, manifest)
    receipt_hash = str(receipt.get("test_suite_hash", "")).strip()
    if (
        not is_clean
        or bool(receipt.get("tamper_detected"))
        or (receipt_hash and receipt_hash != actual_hash)
    ):
        _print_json(
            {
                "tamper_detected": True,
                "passed": False,
                "exercise_id": manifest.get("exercise_id", ""),
                "test_suite_hash": actual_hash,
                "expected_test_suite_hash": expected_hash,
                "error": (
                    f"Official test suite integrity check failed before submit ({RECEIPT_FILENAME} "
                    "rejected). Restore official tests/ and re-run `shipmap verify`."
                ),
            }
        )
        return 2

    payload, canonical = build_verify_payload(receipt, secret)

    if args.dry_run:
        _print_json(
            {
                "dry_run": True,
                "endpoint": f"{api_url}/api/v1/cli/verify",
                "payload": payload,
                "canonical_string": canonical,
                "report": {
                    "test_suite_hash": receipt.get("test_suite_hash"),
                    "passed_count": receipt.get("passed_count", 0),
                    "failed_count": receipt.get("failed_count", 0),
                    "total_count": receipt.get("total_count", 0),
                    "metrics": receipt.get("metrics", {}),
                },
            }
        )
        return 0

    cookie = args.cookie if args.cookie is not None else os.environ.get("SHIPMAP_SESSION_COOKIE")
    username = args.username if args.username is not None else os.environ.get("SHIPMAP_USERNAME")
    password = args.password if args.password is not None else os.environ.get("SHIPMAP_PASSWORD")

    has_cookie = bool(normalize_session_cookie(cookie))
    has_creds = bool(username and username.strip() and password)
    if not has_cookie and not has_creds:
        _print_error(
            "Authentication required for non-dry-run submit. Provide --cookie / SHIPMAP_SESSION_COOKIE "
            "or --username and --password (or use --dry-run).",
            as_json=True,
        )
        return 1

    try:
        response_data = submit_receipt(
            api_url=api_url,
            payload=payload,
            cookie=cookie,
            username=username,
            password=password,
        )
    except CliSubmissionError as exc:
        _print_error(str(exc), as_json=True)
        return 1

    _print_json(response_data)
    return 0


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="shipmap",
        description="ShipMap Tier 3 local verification CLI companion",
    )
    parser.add_argument(
        "--version",
        action="version",
        version=f"shipmap-cli {__version__}",
    )
    subparsers = parser.add_subparsers(dest="command", required=True)

    # list
    p_list = subparsers.add_parser("list", help="List tracks, projects, and exercises")
    p_list.add_argument("--track", help="Filter by track ID or number (e.g. 01 or 01-core-sde)")
    p_list.add_argument(
        "--tier",
        choices=["wasm", "cloud_sandbox", "local_cli"],
        help="Filter by runtime_tier",
    )
    p_list.add_argument("--json", action="store_true", help="Emit JSON output")
    p_list.add_argument(
        "--all",
        action="store_true",
        help="Include inactive/metadata_only tracks",
    )
    p_list.add_argument("--content-dir", help="Path to ShipMap content/ directory")
    p_list.set_defaults(handler=_cmd_list)

    # init
    p_init = subparsers.add_parser(
        "init", help="Initialize a local exercise workspace from starter and test files"
    )
    p_init.add_argument("project", help="Project slug or <project>/<exercise>")
    p_init.add_argument("exercise", nargs="?", help="Exercise slug (defaults to order 1)")
    p_init.add_argument("--dir", help="Target workspace directory")
    p_init.add_argument("--force", action="store_true", help="Overwrite non-empty target directory")
    p_init.add_argument("--content-dir", help="Path to ShipMap content/ directory")
    p_init.set_defaults(handler=_cmd_init)

    # test & verify (identical flags)
    for alias in ("verify", "test"):
        p_ver = subparsers.add_parser(
            alias, help="Run official verification suite and write .shipmap-receipt.json"
        )
        p_ver.add_argument(
            "workspace_dir", nargs="?", default=".", help="Workspace directory (default: .)"
        )
        p_ver.add_argument(
            "--format",
            choices=["json", "text"],
            default="json",
            help="Output format (default: json)",
        )
        p_ver.add_argument(
            "--json",
            action="store_const",
            const="json",
            dest="format",
            help="Alias for --format json",
        )
        p_ver.add_argument(
            "--timeout", type=int, default=120, help="Command timeout in seconds (default: 120)"
        )
        p_ver.add_argument("--content-dir", help="Path to ShipMap content/ directory")
        p_ver.set_defaults(handler=_cmd_verify)

    # submit
    p_sub = subparsers.add_parser(
        "submit", help="Sign verification receipt and submit to /api/v1/cli/verify"
    )
    p_sub.add_argument(
        "workspace_dir", nargs="?", default=".", help="Workspace directory (default: .)"
    )
    p_sub.add_argument(
        "--api-url",
        default=None,
        help="ShipMap API base URL (default: SHIPMAP_API_URL or http://localhost:8000)",
    )
    p_sub.add_argument(
        "--dry-run",
        action="store_true",
        help="Print signed CliVerifyIn payload without making network calls",
    )
    p_sub.add_argument(
        "--run",
        action="store_true",
        help="Run verification before signing and submitting",
    )
    p_sub.add_argument("--secret", help="Override HMAC signing secret")
    p_sub.add_argument("--username", help="ShipMap API username for /api/v1/auth/login")
    p_sub.add_argument("--password", help="ShipMap API password for /api/v1/auth/login")
    p_sub.add_argument(
        "--cookie",
        help="Session cookie token or 'shipmap_session=<token>'",
    )
    p_sub.add_argument(
        "--timeout", type=int, default=120, help="Verification timeout in seconds when --run is set"
    )
    p_sub.add_argument("--content-dir", help="Path to ShipMap content/ directory")
    p_sub.set_defaults(handler=_cmd_submit)

    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    handler = getattr(args, "handler", None)
    if handler is None:
        parser.print_help()
        return 1
    return int(handler(args))


if __name__ == "__main__":
    raise SystemExit(main())
