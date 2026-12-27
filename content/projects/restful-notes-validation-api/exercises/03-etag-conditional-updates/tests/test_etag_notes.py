"""Unit tests for ETag generation, 304 reads, and 412/428 If-Match guards."""

from __future__ import annotations

from etag_notes import ConditionalNotesService, compute_etag


def test_create_get_and_304_conditional_read() -> None:
    svc = ConditionalNotesService()
    status, headers, note = svc.create_note("Deploy checklist", "Run migrations first.")
    assert status == 201
    etag_v1 = headers["ETag"]
    assert etag_v1.startswith('"') and etag_v1.endswith('"')
    assert etag_v1 == compute_etag(note)
    assert note["version"] == 1

    # Conditional GET with matching ETag -> 304 Not Modified
    s304, h304, body304 = svc.get_note(note["id"], if_none_match=etag_v1)
    assert s304 == 304
    assert h304["ETag"] == etag_v1
    assert body304 is None

    # Stale ETag on GET -> 200 with full body
    s200, h200, body200 = svc.get_note(note["id"], if_none_match='"stale"')
    assert s200 == 200
    assert h200["ETag"] == etag_v1
    assert body200 is not None and body200["title"] == "Deploy checklist"


def test_patch_requires_if_match_and_prevents_lost_updates() -> None:
    svc = ConditionalNotesService()
    _, h1, created = svc.create_note("Draft", "Initial body")
    note_id = created["id"]
    etag_v1 = h1["ETag"]

    # Missing If-Match -> 428 Precondition Required
    s428, _, b428 = svc.patch_note(note_id, {"body": "Unchecked"}, if_match=None)
    assert s428 == 428
    assert b428["status"] == 428

    # Client A succeeds with etag_v1 -> version 2 + new ETag
    s200, h2, updated = svc.patch_note(note_id, {"body": "Client A edit"}, if_match=etag_v1)
    assert s200 == 200
    assert updated["version"] == 2
    assert updated["body"] == "Client A edit"
    assert h2["ETag"] != etag_v1

    # Client B arrives late with etag_v1 -> 412 Precondition Failed, Client A edit intact
    s412, h412, b412 = svc.patch_note(note_id, {"body": "Client B overwrite"}, if_match=etag_v1)
    assert s412 == 412
    assert b412["status"] == 412
    assert h412["ETag"] == h2["ETag"]

    _, _, latest = svc.get_note(note_id)
    assert latest is not None and latest["body"] == "Client A edit"
