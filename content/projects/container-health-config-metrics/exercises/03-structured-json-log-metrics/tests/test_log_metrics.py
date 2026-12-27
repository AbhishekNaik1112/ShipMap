"""Contract tests for structured JSON log emitter and metrics aggregator."""

from __future__ import annotations

import json

import pytest

from log_metrics import aggregate_log_metrics, format_log_record


def test_formats_single_line_json_and_sanitizes_newlines() -> None:
    line = format_log_record(
        ts="2026-04-01T12:00:00Z",
        level="info",
        service="gateway",
        route="/v1/items\nInjected",
        status_code=200,
        latency_ms=14.5,
    )
    assert "\n" not in line
    assert "\r" not in line
    parsed = json.loads(line)
    assert parsed == {
        "ts": "2026-04-01T12:00:00Z",
        "level": "INFO",
        "service": "gateway",
        "route": "/v1/items Injected",
        "status_code": 200,
        "latency_ms": 14.5,
    }


def test_rejects_invalid_log_record_fields() -> None:
    with pytest.raises(ValueError):
        format_log_record("2026-04-01T00:00:00Z", "TRACE", "svc", "/", 200, 1.0)
    with pytest.raises(ValueError):
        format_log_record("2026-04-01T00:00:00Z", "INFO", "svc", "/", 99, 1.0)
    with pytest.raises(ValueError):
        format_log_record("2026-04-01T00:00:00Z", "INFO", "svc", "/", 200, -1.0)


def test_aggregates_metrics_p95_and_skips_malformed_lines() -> None:
    lines = [
        format_log_record("2026-04-01T00:00:01Z", "INFO", "api", "/a", 200, float(i * 10))
        for i in range(1, 19)
    ]
    lines.append(format_log_record("2026-04-01T00:00:19Z", "ERROR", "api", "/b", 503, 450.0))
    lines.append(format_log_record("2026-04-01T00:00:20Z", "ERROR", "api", "/b", 500, 900.0))
    lines.extend(["", "NOT JSON AT ALL", '{"status_code": true, "latency_ms": 10}'])

    metrics = aggregate_log_metrics(lines)
    assert metrics == {
        "total_requests": 20,
        "error_5xx_count": 2,
        "error_rate": 0.1,
        "p95_latency_ms": 450.0,
        "malformed_lines": 2,
    }


def test_empty_log_stream_returns_zero_metrics() -> None:
    assert aggregate_log_metrics(["", "   "]) == {
        "total_requests": 0,
        "error_5xx_count": 0,
        "error_rate": 0.0,
        "p95_latency_ms": 0.0,
        "malformed_lines": 0,
    }
