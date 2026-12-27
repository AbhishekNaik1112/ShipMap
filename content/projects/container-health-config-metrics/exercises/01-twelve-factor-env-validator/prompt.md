# Twelve-Factor Environment Validator & Secret Redactor

Implement a fail-fast Twelve-Factor startup configuration validator and log redactor.

## Expected Behavior

- `load_service_config(environ)` validates the provided `Mapping[str, str]`:
  - `SERVICE_NAME`: required, non-empty after strip.
  - `PORT`: optional (default `"8080"`), integer in `1..65535`.
  - `DATABASE_URL`: required, URL with scheme in `{"postgres", "postgresql", "sqlite"}`; `postgres`/`postgresql` URLs require a non-empty hostname (`netloc`), while `sqlite` requires a non-empty path.
  - `LOG_LEVEL`: optional (default `"INFO"`), case-insensitive in `{"DEBUG", "INFO", "WARNING", "ERROR"}` (normalized to uppercase).
  - `ENABLE_METRICS`: optional (default `"true"`), case-insensitive `"true"/"1"/"yes"` -> `True`, `"false"/"0"/"no"` -> `False`; any other string raises `ValueError`.
  - `API_SECRET`: required, non-empty string with length `>= 8` after strip.
- Collect all validation errors and raise `ValueError` listing every offending variable name if any check fails.
- `redact_config_for_logs(config)` returns a new dictionary where any key containing `SECRET`, `TOKEN`, `PASSWORD`, or `KEY` (case-insensitive) has value `"[REDACTED]"`, and any URL string with an embedded password (`scheme://user:pass@host/...`) has the password replaced with `"[REDACTED]"`.
