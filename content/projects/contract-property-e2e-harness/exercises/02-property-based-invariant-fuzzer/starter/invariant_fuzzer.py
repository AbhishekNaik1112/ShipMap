"""Pure-stdlib deterministic property-based generator and counterexample shrinker."""

from __future__ import annotations

import random
from dataclasses import dataclass
from typing import Any, Callable


@dataclass(frozen=True)
class PropertyFailure:
    seed: int
    original_counterexample: Any
    shrunk_counterexample: Any
    shrink_steps: int
    error_message: str


@dataclass(frozen=True)
class FuzzReport:
    passed: bool
    examples_run: int
    seed: int
    failure: PropertyFailure | None


def gen_int(min_value: int, max_value: int) -> Callable[[random.Random], int]:
    """Return a deterministic integer generator over [min_value, max_value]."""
    raise NotImplementedError("Implement gen_int")


def gen_list_of_ints(
    min_len: int,
    max_len: int,
    min_val: int,
    max_val: int,
) -> Callable[[random.Random], list[int]]:
    """Return a deterministic list[int] generator."""
    raise NotImplementedError("Implement gen_list_of_ints")


def gen_text(
    min_len: int,
    max_len: int,
    alphabet: str = "abcdefghijklmnopqrstuvwxyz0123456789-_",
) -> Callable[[random.Random], str]:
    """Return a deterministic string generator."""
    raise NotImplementedError("Implement gen_text")


def shrink_int(value: int, min_value: int = 0) -> list[int]:
    """Generate simpler integer candidates moving toward 0 (or min_value)."""
    raise NotImplementedError("Implement shrink_int")


def shrink_list(items: list[int], min_len: int = 0) -> list[list[int]]:
    """Generate simpler list candidates by removing elements and shrinking items."""
    raise NotImplementedError("Implement shrink_list")


def shrink_text(value: str, min_len: int = 0) -> list[str]:
    """Generate shorter and simpler text candidates."""
    raise NotImplementedError("Implement shrink_text")


def check_property(
    predicate: Callable[[Any], bool],
    generator: Callable[[random.Random], Any],
    shrinker: Callable[[Any], list[Any]],
    *,
    examples: int = 100,
    seed: int = 42,
    max_shrink_steps: int = 200,
) -> FuzzReport:
    """Run seeded property checks and shrink the first failing counterexample."""
    raise NotImplementedError("Implement check_property")
