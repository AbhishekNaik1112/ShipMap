# `shipmap-cli` (`packages/cli`)

Tier 3 local verification companion for ShipMap exercises. Executes official verification suites locally (Python `pytest`, Node/TS `node --test`, Docker, Playwright, k6, and local LLM evaluation harnesses), protects test integrity via deterministic SHA-256 `test_suite_hash` tamper detection, scrubs LLM API keys from captured outputs and receipts, and submits HMAC-SHA256 signed verification receipts to the ShipMap API (`/api/v1/cli/verify`).

## Installation

```bash
pip install -e "packages/cli[test]"
```

## Commands

By default, `shipmap-cli` reads curriculum from `SHIPMAP_SQLITE_PATH` (or `dist/shipmap_local.db`, auto-seeded from `infra/d1/migrations/0001..0003` + `infra/d1/fixtures/ci_fixture.sql` when absent). Pass `--content-dir <path/to/sqlite.db>` to point at a custom SQLite database file.

```bash
# List active tracks, projects, and exercises
shipmap list [--track 01] [--tier local_cli] [--json] [--content-dir path/to/sqlite.db]

# Initialize a local workspace from starter and official test files
shipmap init <project> [exercise] [--dir path/to/workspace] [--force]
shipmap init <project>/<exercise> [--dir path/to/workspace]

# Run verification locally and write .shipmap-receipt.json (outputs structured JSON by default)
shipmap verify [workspace_dir] [--format json|text] [--timeout 120]
shipmap test [workspace_dir] [--format json|text]

# Inspect or submit a signed receipt to /api/v1/cli/verify
shipmap submit [workspace_dir] --api-url http://localhost:8000 --dry-run
shipmap submit [workspace_dir] --api-url http://localhost:8000 --cookie "shipmap_session=..."
shipmap submit [workspace_dir] --api-url http://localhost:8000 --username alice --password "..." --run
```

## Security & Integrity Guarantees

- **Path-traversal protection:** `shipmap init` rejects relative escapes (`..`), absolute paths, or symlink escapes outside `starter/` and `tests/`.
- **Test-suite tamper guard:** `shipmap verify`, `shipmap test`, and `shipmap submit` recompute a deterministic LF-normalized SHA-256 hash (`test_suite_hash`) over `tests/` and exit with code `2` (`tamper_detected: true`) if official tests were modified, deleted, or injected.
- **Zero LLM key persistence:** User API keys (`OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, `OPENROUTER_API_KEY`, `GROQ_API_KEY`) are allowed in ephemeral child processes when set in your shell, and are scrubbed (`[REDACTED]`) from captured stdout, stderr, metrics, and `.shipmap-receipt.json`.
