"""Unit tests for InstrumentedCache telemetry and atomic snapshot persistence."""

from __future__ import annotations

import json
import os
from pathlib import Path

import pytest

from cache_telemetry import InstrumentedCache


class FakeClock:
    def __init__(self, start: float = 10.0) -> None:
        self.now = start

    def __call__(self) -> float:
        return self.now

    def advance(self, seconds: float) -> None:
        self.now += seconds


def test_telemetry_counts_hits_misses_expirations_and_evictions() -> None:
    clock = FakeClock(0.0)
    cache = InstrumentedCache(capacity=2, default_ttl=10.0, clock=clock)

    assert cache.stats() == {
        "hits": 0,
        "misses": 0,
        "expirations": 0,
        "evictions": 0,
        "size": 0,
        "hit_ratio": 0.0,
    }

    cache.set("a", 1, ttl=5.0)
    cache.set("b", 2, ttl=20.0)
    assert cache.get("a") == 1
    assert cache.get("missing") is None

    # Adding "c" evicts "b" (least recently used)
    cache.set("c", 3, ttl=20.0)
    clock.advance(6.0)
    # "a" expired at t=5.0
    assert cache.get("a") is None

    stats = cache.stats()
    assert stats["hits"] == 1
    assert stats["misses"] == 2
    assert stats["expirations"] == 1
    assert stats["evictions"] == 1
    assert stats["size"] == 1
    assert stats["hit_ratio"] == 0.3333


def test_snapshot_roundtrip_skips_expired_and_preserves_remaining_ttl(tmp_path: Path) -> None:
    clock_a = FakeClock(100.0)
    cache_a = InstrumentedCache(capacity=3, default_ttl=30.0, clock=clock_a)
    cache_a.set("short", "stale", ttl=4.0)
    cache_a.set("warm", "alive", ttl=12.0)

    clock_a.advance(5.0)
    snap_path = tmp_path / "cache-snapshot.json"
    exported = cache_a.export_snapshot(snap_path)
    assert exported == 1

    payload = json.loads(snap_path.read_text(encoding="utf-8"))
    assert payload["schema_version"] == 1
    assert len(payload["entries"]) == 1
    assert payload["entries"][0]["key"] == "warm"
    assert payload["entries"][0]["remaining_ttl"] == pytest.approx(7.0)

    # Fresh process clock starts at 0.0
    clock_b = FakeClock(0.0)
    cache_b = InstrumentedCache(capacity=3, default_ttl=30.0, clock=clock_b)
    loaded = cache_b.load_snapshot(snap_path)
    assert loaded == 1
    assert cache_b.get("warm") == "alive"

    clock_b.advance(7.0)
    assert cache_b.get("warm") is None


def test_export_snapshot_cleans_temp_file_on_replace_failure(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    clock = FakeClock(0.0)
    cache = InstrumentedCache(capacity=2, default_ttl=10.0, clock=clock)
    cache.set("k", "initial")

    snap_path = tmp_path / "snapshot.json"
    cache.export_snapshot(snap_path)
    cache.set("k", "updated")

    def boom(_src: str | os.PathLike[str], _dst: str | os.PathLike[str]) -> None:
        raise OSError("Simulated replace failure")

    monkeypatch.setattr(os, "replace", boom)
    with pytest.raises(OSError):
        cache.export_snapshot(snap_path)

    # Original snapshot remains intact and no temp files remain
    files = sorted(p.name for p in tmp_path.iterdir())
    assert files == ["snapshot.json"]
    saved = json.loads(snap_path.read_text(encoding="utf-8"))
    assert saved["entries"][0]["value"] == "initial"
