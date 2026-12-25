"""Atomic JSON task store and CLI state machine."""

from __future__ import annotations

import argparse
import json
import os
import sys
import tempfile
from pathlib import Path
from typing import Any

VALID_STATUSES = ("pending", "in_progress", "done", "failed")
ALLOWED_TRANSITIONS: dict[str, set[str]] = {
    "pending": {"in_progress"},
    "in_progress": {"done", "failed"},
    "failed": {"pending"},
    "done": set(),
}


def load_store(path: Path) -> dict[str, Any]:
    """Load task store from path or return an empty v1 store if missing."""
    if not path.exists():
        return {"schema_version": 1, "tasks": []}
    data = json.loads(path.read_text(encoding="utf-8"))
    if data.get("schema_version") != 1:
        raise ValueError(f"Unsupported schema_version: {data.get('schema_version')!r}")
    return data


def save_store(path: Path, data: dict[str, Any]) -> None:
    """Persist store atomically via a same-directory temp file and os.replace."""
    raise NotImplementedError("Implement atomic save_store using tempfile + os.replace")


def add_task(store: dict[str, Any], task_id: str, title: str) -> dict[str, Any]:
    """Append a new pending task unless task_id already exists."""
    raise NotImplementedError("Implement add_task")


def transition_task(store: dict[str, Any], task_id: str, next_status: str) -> dict[str, Any]:
    """Validate and apply a status transition for task_id."""
    raise NotImplementedError("Implement transition_task")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="task-store")
    parser.add_argument("--store", type=Path, required=True)
    sub = parser.add_subparsers(dest="command", required=True)

    p_add = sub.add_parser("add")
    p_add.add_argument("--id", required=True)
    p_add.add_argument("--title", required=True)

    sub.add_parser("list")

    p_trans = sub.add_parser("transition")
    p_trans.add_argument("--id", required=True)
    p_trans.add_argument("--status", required=True, choices=VALID_STATUSES)

    args = parser.parse_args(argv)
    try:
        store = load_store(args.store)
        if args.command == "add":
            task = add_task(store, args.id, args.title)
            save_store(args.store, store)
            print(json.dumps(task))
        elif args.command == "list":
            print(json.dumps(store["tasks"]))
        elif args.command == "transition":
            task = transition_task(store, args.id, args.status)
            save_store(args.store, store)
            print(json.dumps(task))
        return 0
    except (ValueError, KeyError) as exc:
        print(f"error: {exc}", file=sys.stderr)
        return 1
