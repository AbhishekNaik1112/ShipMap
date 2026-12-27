"""Contract tests for hermetic fixture factory and LIFO teardown scope."""

from __future__ import annotations

import pytest

from fixture_factory import HermeticFixtureScope


def test_deterministic_clock_and_scoped_ids() -> None:
    scope = HermeticFixtureScope(prefix="qa", start_ms=1_000)
    assert scope.clock.now_ms() == 1_000
    assert scope.clock.advance(250) == 1_250
    assert scope.clock.now_ms() == 1_250

    with pytest.raises(ValueError):
        scope.clock.advance(-5)

    assert scope.next_id("user") == "qa-user-1"
    assert scope.next_id("user") == "qa-user-2"
    assert scope.next_id("order") == "qa-order-1"

    with pytest.raises(ValueError):
        scope.next_id("   ")


def test_build_record_deep_copies_nested_defaults_and_overrides() -> None:
    scope = HermeticFixtureScope()
    defaults = {"role": "member", "tags": ["a"], "meta": {"retries": 0}}
    override_tags = ["x"]

    rec1 = scope.build_record(defaults, tags=override_tags)
    rec2 = scope.build_record(defaults)

    rec1["tags"].append("mutated")
    rec1["meta"]["retries"] = 99
    override_tags.append("external-mutation")

    assert defaults == {"role": "member", "tags": ["a"], "meta": {"retries": 0}}
    assert rec2 == {"role": "member", "tags": ["a"], "meta": {"retries": 0}}
    assert rec1["tags"] == ["x", "mutated"]


def test_lifo_teardown_runs_all_callbacks_even_on_failure() -> None:
    scope = HermeticFixtureScope()
    events: list[str] = []

    scope.register_cleanup(lambda: events.append("first"))
    scope.register_cleanup(lambda: (_ for _ in ()).throw(OSError("cleanup boom")))
    scope.register_cleanup(lambda: events.append("third"))

    with pytest.raises(RuntimeError, match="cleanup boom"):
        scope.teardown()

    assert events == ["third", "first"]

    # Queue should be cleared after teardown
    events.clear()
    scope.register_cleanup(lambda: events.append("clean"))
    assert scope.teardown() == 1
    assert events == ["clean"]
