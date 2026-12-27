"""Unit tests for cursor-based keyset pagination and token validation."""

from __future__ import annotations

import pytest

from notes_router import NotesStore, decode_cursor, encode_cursor


def test_cursor_roundtrip_and_invalid_rejection() -> None:
    token = encode_cursor(1700000000, "note-003")
    assert isinstance(token, str) and len(token) > 0
    assert decode_cursor(token) == (1700000000, "note-003")

    for bad in ("", "!!!not-base64!!!", "e30="):
        with pytest.raises(ValueError):
            decode_cursor(bad)


def test_cursor_pagination_tiebreaker_and_no_trailing_cursor() -> None:
    store = NotesStore()
    # Three notes share the exact same created_at timestamp
    for idx in range(1, 5):
        ts = 1000 if idx <= 3 else 1005
        status, note = store.create_note(
            {"title": f"Note {idx}", "body": f"Body {idx}", "tags": ["api"]},
            created_at=ts,
        )
        assert status == 201
        assert note["id"] == f"note-{idx:03d}"

    s1, p1 = store.list_notes(limit=2, tag="api")
    assert s1 == 200
    assert [n["id"] for n in p1["items"]] == ["note-001", "note-002"]
    assert p1["has_more"] is True
    assert p1["next_cursor"] is not None

    # Insert an earlier record while client is paging: keyset cursor still advances cleanly
    store.create_note({"title": "Early", "body": "Backfill", "tags": ["api"]}, created_at=500)

    s2, p2 = store.list_notes(limit=2, cursor=p1["next_cursor"], tag="api")
    assert s2 == 200
    assert [n["id"] for n in p2["items"]] == ["note-003", "note-004"]
    # Exact multiple of limit with zero remaining records -> has_more must be False
    assert p2["has_more"] is False
    assert p2["next_cursor"] is None


def test_bad_limit_and_bad_cursor_return_400() -> None:
    store = NotesStore()
    status_lim, body_lim = store.list_notes(limit=0)
    assert status_lim == 400
    assert body_lim["status"] == 400

    status_cur, body_cur = store.list_notes(limit=5, cursor="bad-token")
    assert status_cur == 400
    assert body_cur["status"] == 400
