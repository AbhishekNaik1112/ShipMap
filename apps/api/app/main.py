"""Minimal Phase 1 placeholder for ShipMap FastAPI backend (Phase 3 scope)."""

from __future__ import annotations

SERVICE_INFO = {
    "name": "shipmap-api",
    "version": "0.1.0",
    "phase": "phase-1-placeholder",
    "status": "scheduled-for-phase-3",
}


def get_status() -> dict[str, str]:
    """Return placeholder service metadata until Phase 3 FastAPI rollout."""
    return dict(SERVICE_INFO)
