"""Application configuration loaded dynamically from environment variables."""

from __future__ import annotations

import json
from pathlib import Path
from typing import Annotated

from pydantic import AliasChoices, Field, field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict


def _default_sqlite_path() -> Path:
    repo_candidate = Path(__file__).resolve().parents[3] / "dist" / "shipmap_local.db"
    return repo_candidate


class Settings(BaseSettings):
    """Runtime settings for ShipMap FastAPI backend."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    database_url: str = "sqlite+aiosqlite:///./shipmap_dev.db"
    redis_url: str = ""
    secret_key: str = "shipmap-dev-secret-change-in-production"
    cli_receipt_secret: str = Field(
        default="shipmap-dev-cli-receipt-secret",
        validation_alias=AliasChoices(
            "CLI_RECEIPT_SECRET",
            "CLI_SIGNING_SECRET",
            "cli_receipt_secret",
        ),
    )
    sandbox_url: str = ""
    github_client_id: str = ""
    github_client_secret: str = ""
    github_redirect_uri: str = "http://localhost:8000/api/v1/auth/github/callback"
    cors_origins: Annotated[list[str], NoDecode] = [
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ]
    cookie_name: str = "shipmap_session"
    cookie_secure: bool = False
    cookie_max_age_seconds: int = 60 * 60 * 24 * 7
    content_dir: str = ""
    sqlite_path: str = Field(
        default="",
        validation_alias=AliasChoices("SHIPMAP_SQLITE_PATH", "sqlite_path"),
    )

    @field_validator("cors_origins", mode="before")
    @classmethod
    def _parse_cors_origins(cls, value: object) -> list[str]:
        if value is None or value == "":
            return ["http://localhost:3000", "http://127.0.0.1:3000"]
        if isinstance(value, list):
            return [str(item).strip() for item in value if str(item).strip()]
        if isinstance(value, str):
            trimmed = value.strip()
            if trimmed.startswith("["):
                parsed = json.loads(trimmed)
                if isinstance(parsed, list):
                    return [str(item).strip() for item in parsed if str(item).strip()]
            return [item.strip() for item in trimmed.split(",") if item.strip()]
        return ["http://localhost:3000", "http://127.0.0.1:3000"]

    @property
    def resolved_sqlite_path(self) -> Path:
        if self.sqlite_path.strip():
            return Path(self.sqlite_path.strip())
        return _default_sqlite_path()

    @property
    def resolved_content_dir(self) -> Path:
        if self.content_dir.strip():
            return Path(self.content_dir.strip())
        return self.resolved_sqlite_path

    @property
    def github_oauth_configured(self) -> bool:
        return bool(self.github_client_id.strip() and self.github_client_secret.strip())

    @property
    def sandbox_configured(self) -> bool:
        return bool(self.sandbox_url.strip())

    @property
    def redis_configured(self) -> bool:
        return bool(self.redis_url.strip())


def get_settings() -> Settings:
    """Return fresh settings instance so env overrides take effect immediately."""
    return Settings()
