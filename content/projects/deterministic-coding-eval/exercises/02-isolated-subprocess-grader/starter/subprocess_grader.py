"""Isolated subprocess trial grader with scrubbed environment and failure taxonomy."""

from __future__ import annotations

import os
import subprocess
import sys
import tempfile
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

OutcomeStatus = Literal["passed", "failed", "timed_out", "error"]


@dataclass(frozen=True)
class TrialOutcome:
    status: OutcomeStatus
    exit_code: int | None
    stderr_excerpt: str
    elapsed_ms: float


def grade_trial(
    candidate_code: str,
    test_code: str,
    *,
    timeout_seconds: float = 2.0,
) -> TrialOutcome:
    """Execute candidate_code + test_code inside an isolated temp subprocess."""
    raise NotImplementedError("Implement isolated subprocess grade_trial")
