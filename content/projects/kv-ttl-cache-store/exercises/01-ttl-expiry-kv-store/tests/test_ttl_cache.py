"""Unit tests for monotonic TTLCache expiration and lazy cleanup."""

from __future__ import annotations

import pytest

from ttl_cache import TTLCache


class FakeClock:
    def __init__(self, start: float = 100.0) -> None:
        self.now = start

    def __call__(self) -> float:
        return self.now

    def advance(self, seconds: float) -> None:
        self.now += seconds


def test_set_get_and_lazy_expiration_boundary() -> None:
    clock = FakeClock(10.0)
    cache = TTLCache(default_ttl=5.0, clock=clock)

    cache.set("session", {"user": "ada"})
    assert cache.get("session") == {"user": "ada"}
    assert len(cache) == 1

    clock.advance(4.9)
    assert cache.get("session") == {"user": "ada"}

    # Exact deadline (10.0 + 5.0 = 15.0) must expire the key
    clock.advance(0.1)
    assert cache.get("session", "missing") == "missing"
    assert len(cache) == 0


def test_overwrite_refreshes_ttl_and_custom_ttl_overrides_default() -> None:
    clock = FakeClock(0.0)
    cache = TTLCache(default_ttl=10.0, clock=clock)

    cache.set("k1", "v1", ttl=3.0)
    clock.advance(2.0)
    assert cache.get("k1") == "v1"

    # Overwriting refreshes deadline from t=2.0 -> expires at t=12.0
    cache.set("k1", "v2")
    clock.advance(5.0)
    assert cache.get("k1") == "v2"

    clock.advance(5.0)
    assert cache.get("k1") is None


def test_delete_purge_and_validation() -> None:
    with pytest.raises(ValueError):
        TTLCache(default_ttl=0)

    clock = FakeClock(50.0)
    cache = TTLCache(default_ttl=4.0, clock=clock)
    with pytest.raises(ValueError):
        cache.set("bad", 1, ttl=-1.0)

    cache.set("a", 1, ttl=2.0)
    cache.set("b", 2, ttl=6.0)
    assert cache.delete("missing") is False

    clock.advance(3.0)
    # "a" already expired at t=52.0; delete returns False and cleans it up
    assert cache.delete("a") is False
    assert cache.purge_expired() == 0
    assert cache.delete("b") is True
    assert len(cache) == 0
