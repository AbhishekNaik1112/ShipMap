"""Hermetic test fixture factory, deterministic clock, and LIFO teardown scope."""

from __future__ import annotations

import copy
from typing import Any, Callable


class HermeticClock:
    """Deterministic virtual clock measured in milliseconds."""

    def __init__(self, start_ms: int = 1_700_000_000_000) -> None:
        self._now_ms = start_ms

    def now_ms(self) -> int:
        raise NotImplementedError("Implement HermeticClock.now_ms")

    def advance(self, delta_ms: int) -> int:
        raise NotImplementedError("Implement HermeticClock.advance")


class HermeticFixtureScope:
    """Isolated per-test fixture scope with unique IDs, deep-copied records, and LIFO teardown."""

    def __init__(self, prefix: str = "test", start_ms: int = 1_700_000_000_000) -> None:
        if not prefix.strip():
            raise ValueError("prefix cannot be blank")
        self.prefix = prefix.strip()
        self.clock = HermeticClock(start_ms=start_ms)
        self._counters: dict[str, int] = {}
        self._cleanups: list[Callable[[], None]] = []

    def next_id(self, kind: str) -> str:
        raise NotImplementedError("Implement HermeticFixtureScope.next_id")

    def build_record(self, defaults: dict[str, Any], **overrides: Any) -> dict[str, Any]:
        raise NotImplementedError("Implement HermeticFixtureScope.build_record")

    def register_cleanup(self, callback: Callable[[], None]) -> None:
        raise NotImplementedError("Implement HermeticFixtureScope.register_cleanup")

    def teardown(self) -> int:
        raise NotImplementedError("Implement HermeticFixtureScope.teardown")
