"""Tests for multi-stage Dockerfile hardening auditor."""

from __future__ import annotations

import pytest

from dockerfile_auditor import audit_dockerfile

HARDENED_DOCKERFILE = """
FROM python:3.12-slim AS builder
WORKDIR /build
RUN apt-get update && apt-get install -y --no-install-recommends gcc build-essential
COPY requirements.txt .
RUN pip wheel --no-cache-dir --wheel-dir /wheels -r requirements.txt

FROM python:3.12-slim AS runtime
WORKDIR /app
COPY --from=builder /wheels /wheels
RUN pip install --no-cache-dir /wheels/* && rm -rf /wheels
COPY app.py .
RUN useradd --create-home --uid 10001 appuser
USER appuser
HEALTHCHECK --interval=30s --timeout=3s CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/healthz')"
CMD ["python", "app.py"]
"""

INSECURE_DOCKERFILE = """
FROM python:latest
WORKDIR /app
RUN apt-get update && apt-get install -y build-essential gcc
ADD https://example.com/config.json /app/config.json
COPY . .
USER root
CMD ["python", "app.py"]
"""


def test_hardened_multistage_dockerfile_passes_cleanly() -> None:
    findings = audit_dockerfile(HARDENED_DOCKERFILE)
    assert findings == []


def test_insecure_dockerfile_triggers_all_expected_rules() -> None:
    findings = audit_dockerfile(INSECURE_DOCKERFILE)
    rule_ids = {f.rule_id for f in findings}
    assert rule_ids == {"DF001", "DF002", "DF003", "DF004", "DF005"}


def test_digest_pinned_base_and_empty_dockerfile_handling() -> None:
    digest_df = """
FROM gcr.io/distroless/python3@sha256:abcdef0123456789
COPY app.py /app/app.py
USER 65532:65532
HEALTHCHECK CMD ["/bin/true"]
CMD ["/app/app.py"]
"""
    assert audit_dockerfile(digest_df) == []

    with pytest.raises(ValueError):
        audit_dockerfile("# comment only\n")
