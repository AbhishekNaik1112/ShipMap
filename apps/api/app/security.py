"""Security utilities: Argon2id passwords, HMAC-SHA256 session cookies, CLI receipts."""

from __future__ import annotations

import hashlib
import hmac
import secrets
import time
from datetime import datetime
from typing import Any

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError
from fastapi import Response

from app.config import Settings, get_settings
from app.database import ensure_utc

_password_hasher = PasswordHasher()


class ApiError(Exception):
    """Structured API error returning top-level {"detail": ..., "code": ...}."""

    def __init__(
        self,
        status_code: int,
        code: str,
        detail: str,
        headers: dict[str, str] | None = None,
        extra: dict[str, Any] | None = None,
    ) -> None:
        super().__init__(detail)
        self.status_code = status_code
        self.code = code
        self.detail = detail
        self.headers = headers
        self.extra = extra or {}


def hash_password(plain_password: str) -> str:
    """Hash a plaintext password using Argon2id."""
    return _password_hasher.hash(plain_password)


def verify_password(plain_password: str, password_hash: str | None) -> tuple[bool, str | None]:
    """Verify password against Argon2id hash; return (is_valid, updated_hash_if_needed)."""
    if not password_hash:
        return False, None
    try:
        is_valid = _password_hasher.verify(password_hash, plain_password)
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        return False, None
    if not is_valid:
        return False, None
    if _password_hasher.check_needs_rehash(password_hash):
        return True, _password_hasher.hash(plain_password)
    return True, None


def create_session_token(user_id: str, settings: Settings | None = None) -> str:
    """Build signed token `{user_id}.{exp_ts}.{nonce}.{hmac_sha256_hex}`."""
    cfg = settings or get_settings()
    exp_ts = int(time.time()) + cfg.cookie_max_age_seconds
    nonce = secrets.token_hex(16)
    payload = f"{user_id}.{exp_ts}.{nonce}"
    sig = hmac.new(
        cfg.secret_key.encode("utf-8"),
        payload.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    return f"{payload}.{sig}"


def verify_session_token(token: str | None, settings: Settings | None = None) -> str | None:
    """Verify signed session cookie token and return user_id if valid and unexpired."""
    if not token or not isinstance(token, str):
        return None
    parts = token.split(".")
    if len(parts) != 4:
        return None
    user_id, exp_str, nonce, provided_sig = parts
    if not user_id or not nonce or len(provided_sig) != 64:
        return None
    try:
        exp_ts = int(exp_str)
    except ValueError:
        return None
    if exp_ts <= int(time.time()):
        return None

    cfg = settings or get_settings()
    payload = f"{user_id}.{exp_str}.{nonce}"
    expected_sig = hmac.new(
        cfg.secret_key.encode("utf-8"),
        payload.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
    if not hmac.compare_digest(expected_sig, provided_sig):
        return None
    return user_id


def set_session_cookie(
    response: Response, user_id: str, settings: Settings | None = None
) -> str:
    """Attach signed HttpOnly SameSite=Lax session cookie to response."""
    cfg = settings or get_settings()
    token = create_session_token(user_id, cfg)
    response.set_cookie(
        key=cfg.cookie_name,
        value=token,
        max_age=cfg.cookie_max_age_seconds,
        httponly=True,
        samesite="lax",
        secure=cfg.cookie_secure,
        path="/",
    )
    return token


def clear_session_cookie(response: Response, settings: Settings | None = None) -> None:
    """Clear session cookie from client."""
    cfg = settings or get_settings()
    response.delete_cookie(
        key=cfg.cookie_name,
        path="/",
        httponly=True,
        samesite="lax",
        secure=cfg.cookie_secure,
    )


def compute_cli_receipt_signature(
    *,
    receipt_id: str,
    exercise_id: str,
    passed: bool,
    exit_code: int,
    stdout_sha256: str,
    verified_at: datetime,
    secret: str | None = None,
) -> str:
    """Compute canonical HMAC-SHA256 hex digest for a shipmap-cli verification receipt."""
    verified_at_iso_z = ensure_utc(verified_at).isoformat().replace("+00:00", "Z")
    canonical = (
        f"{receipt_id}|{exercise_id}|{1 if passed else 0}|"
        f"{exit_code}|{stdout_sha256}|{verified_at_iso_z}"
    )
    key = (secret if secret is not None else get_settings().cli_receipt_secret).encode("utf-8")
    return hmac.new(key, canonical.encode("utf-8"), hashlib.sha256).hexdigest()


def verify_cli_receipt_signature(
    *,
    receipt_id: str,
    exercise_id: str,
    passed: bool,
    exit_code: int,
    stdout_sha256: str,
    verified_at: datetime,
    signature: str,
    secret: str | None = None,
) -> bool:
    """Verify CLI receipt HMAC-SHA256 signature in constant time."""
    expected = compute_cli_receipt_signature(
        receipt_id=receipt_id,
        exercise_id=exercise_id,
        passed=passed,
        exit_code=exit_code,
        stdout_sha256=stdout_sha256,
        verified_at=verified_at,
        secret=secret,
    )
    return hmac.compare_digest(expected, signature.strip())
