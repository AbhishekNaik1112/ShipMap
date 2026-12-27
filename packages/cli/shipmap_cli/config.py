"""Configuration resolution and secret-scrubbing utilities for shipmap-cli."""

from __future__ import annotations

import os
import re
from collections.abc import Mapping
from pathlib import Path
from typing import Any

DEFAULT_CLI_SECRET = "shipmap-dev-cli-receipt-secret"
DEFAULT_API_URL = "http://localhost:8000"

LLM_SECRET_ENV_VARS: tuple[str, ...] = (
    "OPENAI_API_KEY",
    "ANTHROPIC_API_KEY",
    "GEMINI_API_KEY",
    "OPENROUTER_API_KEY",
    "GROQ_API_KEY",
)

_LLM_SECRET_VAR_SET = {name.upper() for name in LLM_SECRET_ENV_VARS}

_ASSIGNMENT_RE = re.compile(
    r"\b("
    + "|".join(re.escape(name) for name in LLM_SECRET_ENV_VARS)
    + r")\s*([=:])\s*(['\"]?)([^\s'\";,]+)\3",
    re.IGNORECASE,
)

_TOKEN_PATTERNS: tuple[re.Pattern[str], ...] = (
    re.compile(r"\bsk-ant-[A-Za-z0-9_-]{12,}\b"),
    re.compile(r"\bsk-proj-[A-Za-z0-9_-]{12,}\b"),
    re.compile(r"\bsk-or-v1-[A-Za-z0-9_-]{12,}\b"),
    re.compile(r"\bsk-[A-Za-z0-9_-]{16,}\b"),
    re.compile(r"\bAIza[0-9A-Za-z_-]{20,}\b"),
    re.compile(r"\bgsk_[A-Za-z0-9_-]{16,}\b"),
)


def resolve_content_dir(explicit: str | Path | None = None) -> Path:
    """Resolve the local ShipMap SQLite DB path (replaces legacy content/ dir)."""
    if explicit is not None and str(explicit).strip():
        candidate = Path(explicit).expanduser().resolve()
        if candidate.is_file():
            return candidate
        raise FileNotFoundError(f"Invalid ShipMap DB path '{candidate}'.")

    for env_key in ("SHIPMAP_SQLITE_PATH", "SHIPMAP_CONTENT_DIR"):
        env_val = os.environ.get(env_key, "").strip()
        if env_val:
            candidate = Path(env_val).expanduser().resolve()
            if candidate.is_file():
                return candidate
            raise FileNotFoundError(f"Invalid {env_key} '{candidate}'.")

    roots = [Path.cwd().resolve(), Path(__file__).resolve().parent]
    seen: set[Path] = set()
    for start in roots:
        for base in (start, *start.parents):
            candidate = (base / "dist" / "shipmap_local.db").resolve()
            if candidate in seen:
                continue
            seen.add(candidate)
            if candidate.is_file() or (base / "infra" / "d1" / "fixtures" / "ci_fixture.sql").is_file():
                return candidate

    raise FileNotFoundError(
        "Could not locate ShipMap SQLite DB or CI fixture. Set SHIPMAP_SQLITE_PATH or pass --content-dir <db-path>."
    )


def resolve_cli_secret(explicit: str | None = None) -> str:
    """Resolve HMAC-SHA256 signing secret matching apps/api/app/config.py."""
    for candidate in (
        explicit,
        os.environ.get("SHIPMAP_CLI_SECRET"),
        os.environ.get("CLI_RECEIPT_SECRET"),
        os.environ.get("CLI_SIGNING_SECRET"),
    ):
        if candidate is not None and candidate.strip():
            return candidate.strip()
    return DEFAULT_CLI_SECRET


def resolve_api_url(explicit: str | None = None) -> str:
    """Resolve ShipMap API base URL."""
    for candidate in (explicit, os.environ.get("SHIPMAP_API_URL")):
        if candidate is not None and candidate.strip():
            return candidate.strip().rstrip("/")
    return DEFAULT_API_URL


def normalize_session_cookie(raw_cookie: str | None) -> str | None:
    """Normalize raw cookie token or Cookie header string to bare shipmap_session value."""
    if raw_cookie is None:
        return None
    cleaned = raw_cookie.strip()
    if not cleaned:
        return None

    # Strip surrounding quotes if present
    if len(cleaned) >= 2 and cleaned[0] == cleaned[-1] and cleaned[0] in ("'", '"'):
        cleaned = cleaned[1:-1].strip()

    if "=" not in cleaned:
        return cleaned

    for part in cleaned.split(";"):
        segment = part.strip()
        if not segment or "=" not in segment:
            continue
        name, value = segment.split("=", 1)
        if name.strip() == "shipmap_session":
            token = value.strip()
            return token or None

    # Fallback: if a single key=value was passed with shipmap_session= prefix already checked
    return None


def scrub_secrets(text: str, env: Mapping[str, str] | None = None) -> str:
    """Scrub known LLM API keys and token patterns from text."""
    if not text:
        return text

    source_env = env if env is not None else os.environ
    result = text

    secret_values: list[str] = []
    for var_name in LLM_SECRET_ENV_VARS:
        val = source_env.get(var_name, "")
        if val and len(val.strip()) >= 4:
            secret_values.append(val.strip())

    # Replace longest secrets first to avoid partial remnants
    for secret in sorted(set(secret_values), key=len, reverse=True):
        result = result.replace(secret, "[REDACTED]")

    result = _ASSIGNMENT_RE.sub(
        lambda m: f"{m.group(1)}{m.group(2)}{m.group(3)}[REDACTED]{m.group(3)}",
        result,
    )
    for pattern in _TOKEN_PATTERNS:
        result = pattern.sub("[REDACTED]", result)

    return result


def scrub_value(value: Any, env: Mapping[str, str] | None = None) -> Any:
    """Recursively scrub secrets from strings, lists, and dicts."""
    if isinstance(value, str):
        return scrub_secrets(value, env=env)
    if isinstance(value, list):
        return [scrub_value(item, env=env) for item in value]
    if isinstance(value, tuple):
        return [scrub_value(item, env=env) for item in value]
    if isinstance(value, dict):
        cleaned: dict[str, Any] = {}
        for k, v in value.items():
            key_str = str(k)
            if key_str.upper() in _LLM_SECRET_VAR_SET:
                cleaned[key_str] = "[REDACTED]"
            else:
                cleaned[key_str] = scrub_value(v, env=env)
        return cleaned
    return value
