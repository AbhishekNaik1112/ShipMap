# Forward-Only SQLite Migration Runner

Build a deterministic forward-only migration runner that tracks applied versions and SHA-256 checksums inside `schema_migrations`.

## Expected Behavior

- Ensure `schema_migrations(version TEXT PRIMARY KEY, checksum TEXT NOT NULL, applied_at TEXT NOT NULL)` exists.
- Discover `*.sql` files in `migrations_dir` sorted by filename (`001_init.sql`, `002_add_tags.sql`, ...).
- Compute `sha256` hex digest of each file's UTF-8 bytes.
- If `version` already exists in `schema_migrations`:
  - Compare stored `checksum` with current digest; raise `MigrationChecksumError` if they differ.
  - Otherwise skip it.
- For each unapplied migration, execute its SQL inside a transaction, insert `(version, checksum, applied_at)` into `schema_migrations`, and commit. Roll back cleanly on any SQL error.
