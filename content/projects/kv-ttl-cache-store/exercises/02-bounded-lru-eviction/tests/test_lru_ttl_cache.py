"""Unit tests for BoundedLRUTTLCache eviction order and TTL interaction."""

from __future__ import annotations

import pytest

from lru_ttl_cache import BoundedLRUTTLCache


class FakeClock:
    def __init__(self, start: float = 0.0) -> None:
        self.now = start

    def __call__(self) -> float:
        return self.now

    def advance(self, seconds: float) -> None:
        self.now += seconds


def test_lru_eviction_respects_read_promotion() -> None:
    clock = FakeClock()
    cache = BoundedLRUTTLCache(capacity=2, default_ttl=30.0, clock=clock)

    assert cache.set("a", 1) is None
    assert cache.set("b", 2) is None
    assert cache.keys() == ["a", "b"]

    # Reading "a" promotes it past "b"
    assert cache.get("a") == 1
    assert cache.keys() == ["b", "a"]

    evicted = cache.set("c", 3)
    assert evicted == "b"
    assert cache.get("b") is None
    assert cache.keys() == ["a", "c"]


def test_update_existing_key_does_not_evict_when_full() -> None:
    clock = FakeClock()
    cache = BoundedLRUTTLCache(capacity=2, default_ttl=30.0, clock=clock)

    cache.set("x", 10)
    cache.set("y", 20)
    evicted = cache.set("x", 11)

    assert evicted is None
    assert cache.get("x") == 11
    assert cache.get("y") == 20
    assert cache.keys() == ["x", "y"]


def test_expired_slot_reclaimed_before_evicting_live_key() -> None:
    clock = FakeClock()
    cache = BoundedLRUTTLCache(capacity=2, default_ttl=10.0, clock=clock)

    cache.set("short", "old", ttl=2.0)
    cache.set("long", "keep", ttl=20.0)

    clock.advance(3.0)
    # "short" expired at t=2.0, so inserting "fresh" reclaims its slot with no live eviction
    evicted = cache.set("fresh", "new")
    assert evicted is None
    assert len(cache) == 2
    assert cache.get("long") == "keep"
    assert cache.get("fresh") == "new"


def test_constructor_validation() -> None:
    with pytest.raises(ValueError):
        BoundedLRUTTLCache(capacity=0, default_ttl=5.0)
    with pytest.raises(ValueError):
        BoundedLRUTTLCache(capacity=2, default_ttl=0.0)
