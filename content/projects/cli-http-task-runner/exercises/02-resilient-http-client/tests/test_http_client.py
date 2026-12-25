"""Tests for resilient HTTP retry behavior."""

from __future__ import annotations

import pytest

from resilient_client import HttpResponse, request_with_retry


def test_post_without_idempotency_key_does_not_retry() -> None:
    calls = 0

    def transport(method: str, url: str, headers: dict[str, str]) -> HttpResponse:
        nonlocal calls
        calls += 1
        return HttpResponse(status_code=503)

    resp = request_with_retry(transport, "POST", "https://api.example.test/pay")
    assert resp.status_code == 503
    assert calls == 1


def test_post_with_idempotency_key_retries_and_honors_retry_after() -> None:
    sleeps: list[float] = []
    responses = iter([
        HttpResponse(status_code=429, headers={"Retry-After": "2.0"}),
        HttpResponse(status_code=503),
        HttpResponse(status_code=200, body="ok"),
    ])

    resp = request_with_retry(
        lambda m, u, h: next(responses),
        "POST",
        "https://api.example.test/pay",
        headers={"Idempotency-Key": "req-123"},
        base_delay=0.5,
        max_delay=4.0,
        sleep_fn=sleeps.append,
        rand_fn=lambda: 0.5,
    )
    assert resp.status_code == 200
    assert len(sleeps) == 2
    assert sleeps[0] == pytest.approx(2.0)
    assert sleeps[1] == pytest.approx(0.5)


def test_permanent_400_stops_immediately() -> None:
    calls = 0

    def transport(method: str, url: str, headers: dict[str, str]) -> HttpResponse:
        nonlocal calls
        calls += 1
        return HttpResponse(status_code=400, body="bad payload")

    resp = request_with_retry(transport, "GET", "https://api.example.test/items")
    assert resp.status_code == 400
    assert calls == 1
