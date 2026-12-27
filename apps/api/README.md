# ShipMap API (`apps/api`)

FastAPI backend for ShipMap Phase 3: PostgreSQL 16 (`asyncpg`) & SQLite (`aiosqlite`) persistence, Redis (`redis>=5.0`) with in-memory fallback, Argon2id auth + HMAC-SHA256 signed session cookies, GitHub OAuth hooks, LWW workspace/snapshot/progress/note sync, FSRS-4.5 spaced repetition, rate-limited Tier 2 sandbox proxy, `shipmap-cli` HMAC-SHA256 receipt verification, and exercise discussions.

## Quickstart (Zero-Config Local Dev)

```bash
# From repository root (using .venv)
uv pip install --python .venv/Scripts/python.exe -e "apps/api[test]"

# Run Alembic migrations (defaults to sqlite+aiosqlite:///./shipmap_dev.db)
.venv/Scripts/python.exe -m alembic -c apps/api/alembic.ini upgrade head

# Start API server
.venv/Scripts/python.exe -m uvicorn app.main:app --app-dir apps/api --reload --port 8000
```

## Environment Variables

- `DATABASE_URL`: Defaults to `sqlite+aiosqlite:///./shipmap_dev.db`. Set `postgresql+asyncpg://user:pass@host:5432/shipmap` for PostgreSQL 16.
- `SHIPMAP_SQLITE_PATH`: Path to the curriculum SQLite database (defaults to `dist/shipmap_local.db`, auto-seeded from `infra/d1/migrations/0001..0003` + `infra/d1/fixtures/ci_fixture.sql` if absent).
- `REDIS_URL`: Optional. Uses async-safe in-memory TTL + sliding-window fallback when unset.
- `SECRET_KEY`: HMAC-SHA256 signing key for `shipmap_session` cookies.
- `CLI_RECEIPT_SECRET`: HMAC-SHA256 verification key for `shipmap-cli` receipts.
- `SANDBOX_URL`: Optional Tier 2 sandbox execution URL (`POST /api/v1/execute/run` returns `503 sandbox_unconfigured` when unset).
- `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `GITHUB_REDIRECT_URI`: Optional GitHub OAuth configuration.
- `CORS_ORIGINS`: Comma-separated or JSON list of allowed frontend origins (default `http://localhost:3000,http://127.0.0.1:3000`).
- `COOKIE_SECURE`: `false` for local HTTP dev, `true` in HTTPS production.

## Migrations

```bash
.venv/Scripts/python.exe -m alembic -c apps/api/alembic.ini upgrade head
```

## Tests

```bash
.venv/Scripts/python.exe -m pytest tests/test_api.py
```
