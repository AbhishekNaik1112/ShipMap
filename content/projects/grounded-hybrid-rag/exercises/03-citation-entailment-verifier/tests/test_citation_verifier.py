"""Tests for claim-level citation verification."""

from __future__ import annotations

import pytest

from citation_verifier import verify_citations


def test_supported_citations_pass_with_full_recall_and_precision() -> None:
    chunks = {
        "rfc9110:0": "PUT and DELETE requests are idempotent under HTTP semantics.",
        "rrf:1": "Reciprocal rank fusion defaults smoothing constant k to 60.",
    }
    answer = (
        "PUT requests are idempotent under HTTP semantics [rfc9110:0]. "
        "Reciprocal rank fusion uses smoothing constant k equal to 60 [rrf:1]."
    )
    report = verify_citations(answer, chunks, min_overlap=0.5)
    assert report.citation_recall == pytest.approx(1.0)
    assert report.citation_precision == pytest.approx(1.0)
    assert report.fabricated_ids == ()
    assert report.should_abstain is False


def test_fabricated_and_irrelevant_citations_trigger_abstention() -> None:
    chunks = {
        "rfc9110:0": "PUT and DELETE requests are idempotent.",
        "notes:2": "SQLite requires PRAGMA foreign_keys enabled per connection.",
    }
    answer = (
        "PUT requests are idempotent [rfc9110:0][notes:2]. "
        "Graph caches expire hourly [missing:9]."
    )
    report = verify_citations(answer, chunks, min_overlap=0.5)
    assert "missing:9" in report.fabricated_ids
    assert report.citation_precision < 1.0
    assert report.should_abstain is True
