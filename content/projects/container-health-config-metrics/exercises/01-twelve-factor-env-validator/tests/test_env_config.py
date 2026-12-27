"""Contract tests for Twelve-Factor environment validator."""

from __future__ import annotations

import pytest

from env_config import load_service_config, redact_config_for_logs


def test_loads_valid_config_with_defaults_and_strict_bools() -> None:
    cfg = load_service_config(
        {
            "SERVICE_NAME": "billing-api",
            "DATABASE_URL": "postgresql://app:topsecret@db.internal:5432/billing",
            "API_SECRET": "super-secret-value",
            "ENABLE_METRICS": "false",
            "LOG_LEVEL": "debug",
        }
    )
    assert cfg == {
        "SERVICE_NAME": "billing-api",
        "PORT": 8080,
        "DATABASE_URL": "postgresql://app:topsecret@db.internal:5432/billing",
        "LOG_LEVEL": "DEBUG",
        "ENABLE_METRICS": False,
        "API_SECRET": "super-secret-value",
    }

    redacted = redact_config_for_logs(cfg)
    assert redacted["API_SECRET"] == "[REDACTED]"
    assert "topsecret" not in redacted["DATABASE_URL"]
    assert "[REDACTED]" in redacted["DATABASE_URL"]
    assert redacted["SERVICE_NAME"] == "billing-api"
    # Original config dict must not be mutated
    assert cfg["API_SECRET"] == "super-secret-value"


@pytest.mark.parametrize(
    ("overrides", "expected_var"),
    [
        ({"SERVICE_NAME": "   "}, "SERVICE_NAME"),
        ({"PORT": "70000"}, "PORT"),
        ({"PORT": "abc"}, "PORT"),
        ({"DATABASE_URL": "http://not-a-db"}, "DATABASE_URL"),
        ({"LOG_LEVEL": "TRACE"}, "LOG_LEVEL"),
        ({"ENABLE_METRICS": "maybe"}, "ENABLE_METRICS"),
        ({"API_SECRET": "short"}, "API_SECRET"),
    ],
)
def test_rejects_invalid_env_vars(overrides: dict[str, str], expected_var: str) -> None:
    base = {
        "SERVICE_NAME": "orders-api",
        "DATABASE_URL": "sqlite:///orders.db",
        "API_SECRET": "valid-secret-key",
    }
    base.update(overrides)
    with pytest.raises(ValueError, match=expected_var):
        load_service_config(base)


def test_reports_multiple_missing_vars_in_one_error() -> None:
    with pytest.raises(ValueError) as exc_info:
        load_service_config({})
    msg = str(exc_info.value)
    assert "SERVICE_NAME" in msg
    assert "DATABASE_URL" in msg
    assert "API_SECRET" in msg
