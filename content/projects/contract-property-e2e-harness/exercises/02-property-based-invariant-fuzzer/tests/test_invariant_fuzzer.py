"""Tests for pure-stdlib seeded property-based invariant fuzzer."""

from __future__ import annotations

from invariant_fuzzer import (
    check_property,
    gen_int,
    gen_list_of_ints,
    gen_text,
    shrink_int,
    shrink_list,
    shrink_text,
)


def test_passing_sorting_invariants_with_deterministic_seed() -> None:
    def prop_sorted_preserves_length_and_order(nums: list[int]) -> bool:
        out = sorted(nums)
        return len(out) == len(nums) and all(out[i] <= out[i + 1] for i in range(len(out) - 1))

    report = check_property(
        prop_sorted_preserves_length_and_order,
        gen_list_of_ints(0, 20, -100, 100),
        shrink_list,
        examples=120,
        seed=7,
    )
    assert report.passed is True
    assert report.examples_run == 120
    assert report.failure is None


def test_shrinking_reduces_counterexample_deterministically() -> None:
    # Fails whenever a list contains any value >= 10
    def prop_all_below_ten(nums: list[int]) -> bool:
        return all(n < 10 for n in nums)

    r1 = check_property(
        prop_all_below_ten,
        gen_list_of_ints(1, 15, 0, 200),
        shrink_list,
        examples=100,
        seed=99,
    )
    r2 = check_property(
        prop_all_below_ten,
        gen_list_of_ints(1, 15, 0, 200),
        shrink_list,
        examples=100,
        seed=99,
    )
    assert r1.passed is False
    assert r1.failure is not None
    assert r1.failure.shrunk_counterexample == [10]
    assert r1.failure.shrink_steps >= 1
    assert r1 == r2


def test_text_and_int_exception_shrinking() -> None:
    def prop_no_hyphen(text: str) -> bool:
        if "-" in text:
            raise ValueError("hyphen forbidden")
        return True

    report = check_property(
        prop_no_hyphen,
        gen_text(1, 20),
        shrink_text,
        examples=100,
        seed=13,
    )
    assert report.passed is False
    assert report.failure is not None
    assert report.failure.shrunk_counterexample == "-"
    assert "hyphen" in report.failure.error_message

    assert 0 in shrink_int(50)
    assert 0 not in shrink_int(0)
    assert check_property(lambda n: n == n, gen_int(-5, 5), shrink_int, examples=20, seed=1).passed
