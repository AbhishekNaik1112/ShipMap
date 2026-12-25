"""Strict JSON Schema / Pydantic v2 extraction with bounded repair retries."""

from __future__ import annotations

import json
import re
from typing import Callable, TypeVar

from pydantic import BaseModel, ConfigDict, ValidationError

T = TypeVar("T", bound=BaseModel)
FENCE_RE = re.compile(r"```(?:json)?\s*(.*?)\s*```", re.DOTALL | re.IGNORECASE)


class ExtractionFailedError(RuntimeError):
    """Raised when structured output validation fails after all repair retries."""


class StrictBaseModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


def extract_json_payload(raw_text: str) -> object:
    """Strip optional markdown code fences and parse JSON."""
    raise NotImplementedError("Implement extract_json_payload")


def extract_structured(
    completion_fn: Callable[[list[dict[str, str]]], str],
    prompt: str,
    model_cls: type[T],
    *,
    max_retries: int = 2,
) -> T:
    """Invoke completion_fn and repair JSON/ValidationError up to max_retries times."""
    raise NotImplementedError("Implement extract_structured")
