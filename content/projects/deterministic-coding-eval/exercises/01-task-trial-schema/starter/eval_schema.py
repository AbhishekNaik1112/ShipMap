"""Canonical Pydantic v2 task and trial contract for coding evals."""

from __future__ import annotations

import hashlib
import json
from pathlib import Path

from pydantic import BaseModel, ConfigDict, Field


class EvalTask(BaseModel):
    model_config = ConfigDict(extra="forbid")

    task_id: str = Field(min_length=1)
    prompt: str = Field(min_length=1)
    entry_point: str = Field(min_length=1)
    test_code: str = Field(min_length=1)
    timeout_seconds: float = Field(gt=0.0, default=5.0)


class EvalTrial(BaseModel):
    model_config = ConfigDict(extra="forbid")

    task_id: str = Field(min_length=1)
    trial_index: int = Field(ge=0)
    candidate_code: str
    model_id: str = Field(min_length=1)
    temperature: float = Field(ge=0.0, le=2.0)


def compute_prompt_hash(prompt: str) -> str:
    """Compute cross-platform SHA-256 hex digest normalizing CRLF -> LF."""
    raise NotImplementedError("Implement compute_prompt_hash")


def load_eval_suite(
    tasks_jsonl: Path, trials_jsonl: Path
) -> tuple[dict[str, EvalTask], list[EvalTrial]]:
    """Load and cross-validate tasks and trials JSONL files."""
    raise NotImplementedError("Implement load_eval_suite")
