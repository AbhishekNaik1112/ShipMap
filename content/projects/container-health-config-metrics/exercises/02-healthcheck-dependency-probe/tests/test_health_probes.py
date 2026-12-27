"""Contract tests for liveness and readiness dependency probes."""

from __future__ import annotations

import pytest

from health_probes import evaluate_liveness, evaluate_readiness


def test_liveness_checks_process_and_lag_threshold() -> None:
    status, body = evaluate_liveness(True, 45.0, max_lag_ms=500.0)
    assert status == 200
    assert body == {"status": "alive", "lag_ms": 45.0}

    status_lag, body_lag = evaluate_liveness(True, 620.0, max_lag_ms=500.0)
    assert status_lag == 503
    assert body_lag["status"] == "unhealthy"

    status_dead, _ = evaluate_liveness(False, 5.0)
    assert status_dead == 503


def test_readiness_handles_ready_degraded_and_not_ready() -> None:
    s_ok, b_ok = evaluate_readiness(
        {
            "postgres": {"healthy": True, "critical": True, "latency_ms": 4.2},
            "redis_cache": {"healthy": True, "critical": False, "latency_ms": 1.1},
        }
    )
    assert s_ok == 200
    assert b_ok["status"] == "ready"
    assert b_ok["ready"] is True
    assert b_ok["failing_critical"] == []
    assert b_ok["failing_optional"] == []

    s_deg, b_deg = evaluate_readiness(
        {
            "postgres": {"healthy": True, "critical": True, "latency_ms": 4.2},
            "redis_cache": {"healthy": False, "critical": False, "latency_ms": 200.0},
        }
    )
    assert s_deg == 200
    assert b_deg["status"] == "degraded"
    assert b_deg["ready"] is True
    assert b_deg["failing_optional"] == ["redis_cache"]

    s_down, b_down = evaluate_readiness(
        {
            "postgres": {"healthy": False, "critical": True, "latency_ms": 1500.0},
            "redis_cache": {"healthy": False, "critical": False, "latency_ms": 200.0},
        }
    )
    assert s_down == 503
    assert b_down["status"] == "not_ready"
    assert b_down["ready"] is False
    assert b_down["failing_critical"] == ["postgres"]
    assert b_down["failing_optional"] == ["redis_cache"]


def test_rejects_invalid_probe_inputs() -> None:
    with pytest.raises(ValueError):
        evaluate_liveness(True, -1.0)
    with pytest.raises(ValueError):
        evaluate_liveness(True, 10.0, max_lag_ms=0.0)
    with pytest.raises(ValueError):
        evaluate_readiness({})
    with pytest.raises(ValueError):
        evaluate_readiness({"db": {"healthy": True, "critical": True, "latency_ms": -0.5}})
