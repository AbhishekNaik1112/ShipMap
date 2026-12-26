"""Static multi-stage Dockerfile security and hardening auditor."""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class AuditFinding:
    rule_id: str
    severity: str
    line: int
    message: str


def audit_dockerfile(dockerfile_text: str) -> list[AuditFinding]:
    """Audit a Dockerfile for pinning, multi-stage isolation, non-root user, ADD, and HEALTHCHECK."""
    raise NotImplementedError("Implement audit_dockerfile")
