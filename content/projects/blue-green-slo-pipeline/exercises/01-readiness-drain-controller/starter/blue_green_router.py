"""Blue/green readiness gate, graceful draining, and rollback controller."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any


@dataclass
class SlotState:
    name: str
    version: str
    healthy: bool
    ready_checks_passed: int
    active_connections: int = 0
    draining: bool = False


class BlueGreenController:
    def __init__(
        self,
        *,
        active_slot: str = "blue",
        blue_version: str = "v1",
        green_version: str = "v2",
        min_ready_checks: int = 2,
    ) -> None:
        raise NotImplementedError("Implement BlueGreenController.__init__")

    def record_probe(self, slot: str, *, ok: bool) -> SlotState:
        raise NotImplementedError("Implement record_probe")

    def begin_request(self, request_id: str) -> str:
        raise NotImplementedError("Implement begin_request")

    def finish_request(self, request_id: str) -> None:
        raise NotImplementedError("Implement finish_request")

    def cutover(self, target_slot: str) -> dict[str, Any]:
        raise NotImplementedError("Implement cutover")

    def can_stop_slot(self, slot: str) -> bool:
        raise NotImplementedError("Implement can_stop_slot")

    def rollback(self) -> str:
        raise NotImplementedError("Implement rollback")
