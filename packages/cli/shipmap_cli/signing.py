"""HMAC-SHA256 receipt signing and ShipMap API submission client."""

from __future__ import annotations

import hashlib
import hmac
from datetime import datetime, timezone
from typing import Any

import httpx

from shipmap_cli.config import normalize_session_cookie


class CliSubmissionError(RuntimeError):
    """Raised when submitting a CLI receipt to the ShipMap API fails."""

    def __init__(self, message: str, status_code: int | None = None) -> None:
        super().__init__(message)
        self.status_code = status_code


def ensure_utc_iso_z(value: str | datetime) -> str:
    """Normalize a datetime or ISO-8601 timestamp string to UTC ISO-8601 ending with 'Z'."""
    if isinstance(value, str):
        cleaned = value.strip()
        if cleaned.endswith("Z"):
            cleaned = cleaned[:-1] + "+00:00"
        dt = datetime.fromisoformat(cleaned)
    else:
        dt = value

    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    else:
        dt = dt.astimezone(timezone.utc)
    return dt.isoformat().replace("+00:00", "Z")


def build_canonical_string(
    *,
    receipt_id: str,
    exercise_id: str,
    passed: bool,
    exit_code: int,
    stdout_sha256: str,
    verified_at: str | datetime,
) -> str:
    """Build exact canonical string matching apps/api/app/security.py."""
    verified_at_iso_z = ensure_utc_iso_z(verified_at)
    return (
        f"{receipt_id}|{exercise_id}|{1 if passed else 0}|"
        f"{exit_code}|{stdout_sha256}|{verified_at_iso_z}"
    )


def sign_receipt(
    *,
    receipt_id: str,
    exercise_id: str,
    passed: bool,
    exit_code: int,
    stdout_sha256: str,
    verified_at: str | datetime,
    secret: str,
) -> tuple[str, str]:
    """Compute (signature_hex, canonical_string) for a verification receipt."""
    canonical = build_canonical_string(
        receipt_id=receipt_id,
        exercise_id=exercise_id,
        passed=passed,
        exit_code=exit_code,
        stdout_sha256=stdout_sha256,
        verified_at=verified_at,
    )
    signature = hmac.new(
        secret.encode("utf-8"),
        canonical.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    return signature, canonical


def build_verify_payload(receipt: dict[str, Any], secret: str) -> tuple[dict[str, Any], str]:
    """Construct /api/v1/cli/verify CliVerifyIn payload and canonical string from receipt."""
    receipt_id = str(receipt["receipt_id"])
    exercise_id = str(receipt["exercise_id"])
    passed = bool(receipt["passed"])
    exit_code = int(receipt["exit_code"])
    duration_ms = receipt.get("duration_ms")
    stdout_sha256 = str(receipt["stdout_sha256"])
    verified_at_iso_z = ensure_utc_iso_z(receipt["verified_at"])

    signature, canonical = sign_receipt(
        receipt_id=receipt_id,
        exercise_id=exercise_id,
        passed=passed,
        exit_code=exit_code,
        stdout_sha256=stdout_sha256,
        verified_at=verified_at_iso_z,
        secret=secret,
    )

    payload: dict[str, Any] = {
        "receipt_id": receipt_id,
        "exercise_id": exercise_id,
        "passed": passed,
        "exit_code": exit_code,
        "duration_ms": int(duration_ms) if duration_ms is not None else None,
        "stdout_sha256": stdout_sha256,
        "verified_at": verified_at_iso_z,
        "signature": signature,
    }
    return payload, canonical


def _extract_error_detail(resp: httpx.Response) -> str:
    try:
        data = resp.json()
        if isinstance(data, dict):
            detail = data.get("detail") or data.get("message")
            code = data.get("code")
            if detail and code:
                return f"{code}: {detail}"
            if detail:
                return str(detail)
    except ValueError:
        pass
    return resp.text.strip() or f"HTTP {resp.status_code}"


def submit_receipt(
    *,
    api_url: str,
    payload: dict[str, Any],
    cookie: str | None = None,
    username: str | None = None,
    password: str | None = None,
    timeout_s: float = 30.0,
    transport: httpx.BaseTransport | None = None,
) -> dict[str, Any]:
    """Authenticate if needed and POST signed receipt to /api/v1/cli/verify."""
    base_url = api_url.rstrip("/")
    normalized_cookie = normalize_session_cookie(cookie)
    if cookie is not None and cookie.strip() and not normalized_cookie:
        raise CliSubmissionError(
            "Invalid --cookie format. Provide raw token or 'shipmap_session=<token>'."
        )

    client_kwargs: dict[str, Any] = {"base_url": base_url, "timeout": timeout_s}
    if transport is not None:
        client_kwargs["transport"] = transport

    with httpx.Client(**client_kwargs) as client:
        if normalized_cookie:
            client.cookies.set("shipmap_session", normalized_cookie)
        elif username and password:
            try:
                login_resp = client.post(
                    "/api/v1/auth/login",
                    json={"username": username, "password": password},
                )
            except httpx.HTTPError as exc:
                raise CliSubmissionError(f"Login request failed: {exc}") from exc
            if login_resp.status_code >= 400:
                raise CliSubmissionError(
                    f"Login failed ({login_resp.status_code}): {_extract_error_detail(login_resp)}",
                    status_code=login_resp.status_code,
                )
        else:
            raise CliSubmissionError(
                "Authentication required. Pass --cookie / SHIPMAP_SESSION_COOKIE or --username + --password."
            )

        try:
            verify_resp = client.post("/api/v1/cli/verify", json=payload)
        except httpx.HTTPError as exc:
            raise CliSubmissionError(f"Verification submit failed: {exc}") from exc

        if verify_resp.status_code >= 400:
            raise CliSubmissionError(
                f"API rejected receipt ({verify_resp.status_code}): {_extract_error_detail(verify_resp)}",
                status_code=verify_resp.status_code,
            )

        result = verify_resp.json()
        return result if isinstance(result, dict) else {"result": result}
