"""Markdown-fenced JSON extraction and strict Pydantic v2 validation feedback."""

from __future__ import annotations

import json
import re
from typing import TypeVar

from pydantic import BaseModel, ConfigDict, ValidationError

T = TypeVar("T", bound=BaseModel)
FENCE_RE = re.compile(r"```(?:json)?\s*(.*?)\s*```", re.DOTALL | re.IGNORECASE)


class StrictPayloadModel(BaseModel):
    """Base model forbidding unexpected extra keys from LLM outputs."""

    model_config = ConfigDict(extra="forbid")


def extract_json_block(raw_text: str) -> str:
    """Extract JSON string from optional markdown fences or surrounding prose."""
    raise NotImplementedError("Implement extract_json_block")


def validate_model_json(raw_text: str, model_cls: type[T]) -> tuple[T | None, str | None]:
    """Parse and validate raw_text against model_cls, returning (model, error_feedback)."""
    raise NotImplementedError("Implement validate_model_json")
