"""Tests for blue/green readiness gate and graceful draining controller."""

from __future__ import annotations

import pytest

from blue_green_router import BlueGreenController


def test_cutover_requires_consecutive_readiness_probes_and_drains_gracefully() -> None:
    ctrl = BlueGreenController(min_ready_checks=2)
    assert ctrl.begin_request("req-1") == "blue"
    assert ctrl.begin_request("req-2") == "blue"

    # Single probe is not enough
    ctrl.record_probe("green", ok=True)
    with pytest.raises(RuntimeError):
        ctrl.cutover("green")

    # Failed probe resets streak
    ctrl.record_probe("green", ok=False)
    ctrl.record_probe("green", ok=True)
    with pytest.raises(RuntimeError):
        ctrl.cutover("green")

    # Two consecutive passing probes unlock cutover
    ctrl.record_probe("green", ok=True)
    summary = ctrl.cutover("green")
    assert summary == {"active_slot": "green", "draining_slot": "blue", "in_flight": 2}
    assert ctrl.can_stop_slot("blue") is False
    assert ctrl.can_stop_slot("green") is False

    # New requests route to green while blue drains
    assert ctrl.begin_request("req-3") == "green"
    ctrl.finish_request("req-1")
    assert ctrl.can_stop_slot("blue") is False
    ctrl.finish_request("req-2")
    assert ctrl.can_stop_slot("blue") is True


def test_instant_rollback_requires_healthy_standby() -> None:
    ctrl = BlueGreenController(min_ready_checks=2)
    ctrl.record_probe("green", ok=True)
    ctrl.record_probe("green", ok=True)
    ctrl.cutover("green")

    assert ctrl.rollback() == "blue"
    assert ctrl.begin_request("req-after-rollback") == "blue"

    # If green becomes unhealthy, rolling forward/back to green is blocked
    ctrl.record_probe("green", ok=False)
    with pytest.raises(RuntimeError):
        ctrl.rollback()
