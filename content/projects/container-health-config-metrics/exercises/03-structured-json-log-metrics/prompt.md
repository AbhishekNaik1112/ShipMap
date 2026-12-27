# Structured JSON Log Emitter & p95 Metrics Aggregator

Implement a single-line structured JSON log formatter and a fault-tolerant log metrics aggregator computing 5xx error rates and p95 tail latency.

## Expected Behavior

- `format_log_record(ts, level, service, route, status_code, latency_ms) -> str`:
  - Validate non-empty `ts`, `service`, `route`; `level.upper()` in `{"DEBUG", "INFO", "WARNING", "ERROR"}`; `100 <= status_code <= 599` (reject `bool`); `latency_ms >= 0` (reject `bool`). Raise `ValueError` on invalid input.
  - Replace `\r` and `\n` in string fields with spaces so the serialized JSON output never spans multiple lines.
  - Return compact single-line JSON with keys `ts`, `level` (uppercased), `service`, `route`, `status_code`, `latency_ms`.
- `aggregate_log_metrics(log_lines) -> dict[str, Any]`:
  - Skip blank/whitespace-only lines without counting them as malformed.
  - For each non-blank line, parse JSON; if invalid JSON, not a `dict`, or missing numeric `status_code`/`latency_ms` (or `bool`), increment `malformed_lines` and continue.
  - Return:
    - `total_requests`: count of valid records
    - `error_5xx_count`: count of valid records with `500 <= status_code <= 599`
    - `error_rate`: `round(error_5xx_count / total_requests, 4)` (`0.0` if `total_requests == 0`)
    - `p95_latency_ms`: nearest-rank 95th percentile (`sorted_latencies[math.ceil(0.95 * n) - 1]`, rounded to 2 decimals; `0.0` if `n == 0`)
    - `malformed_lines`: count of malformed non-blank lines
