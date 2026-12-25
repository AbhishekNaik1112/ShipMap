"""Resilient HTTP client with idempotency guards and full-jitter backoff."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Callable

TRANSIENT_STATUSES = frozenset({429, 502, 503, 504})
IDEMPOTENT_METHODS = frozenset({"GET", "HEAD", "PUT", "DELETE", "OPTIONS"})


@dataclass(frozen=True)
class HttpResponse:
    status_code: int
    headers: dict[str, str] = field(default_factory=dict)
    body: str = ""


TransportFn = Callable[[str, str, dict[str, str]], HttpResponse]


def is_retryable_method(method: str, headers: dict[str, str]) -> bool:
    """Return True if HTTP method is safe to retry under RFC 9110 or carries Idempotency-Key."""
    raise NotImplementedError("Implement is_retryable_method")


def compute_backoff_delay(
    attempt: int,
    base_delay: float,
    max_delay: float,
    retry_after: float | None,
    rand_unit: float,
) -> float:
    """Calculate full-jitter backoff respecting Retry-After and max_delay."""
    raise NotImplementedError("Implement compute_backoff_delay")


def request_with_retry(
    transport: TransportFn,
    method: str,
    url: str,
    *,
    headers: dict[str, str] | None = None,
    max_attempts: int = 4,
    base_delay: float = 0.25,
    max_delay: float = 5.0,
    sleep_fn: Callable[[float], None] = lambda _s: None,
    rand_fn: Callable[[], float] = lambda: 0.5,
) -> HttpResponse:
    """Execute HTTP request with idempotency checks and bounded retries."""
    raise NotImplementedError("Implement request_with_retry")
