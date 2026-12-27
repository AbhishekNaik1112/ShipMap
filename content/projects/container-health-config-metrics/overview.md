# Container Healthcheck, Env Config & Log Metrics Basics

Production services fail predictably when configuration errors wait until midnight to crash, liveness probes restart containers during brief database hiccups, or unstructured logs break monitoring dashboards.

## What You Will Build

1. **Twelve-Factor Env Validator (`01-twelve-factor-env-validator`)**: Parse and validate required ports, database URLs, strict booleans, and secrets at startup while redacting credentials in diagnostic logs.
2. **Healthcheck Dependency Probe (`02-healthcheck-dependency-probe`)**: Separate process liveness from critical/optional dependency readiness and return proper HTTP `200`/`503` status codes.
3. **Structured JSON Log Metrics (`03-structured-json-log-metrics`)**: Emit guaranteed single-line JSON log records and aggregate request counts, 5xx error rates, malformed line counts, and p95 latency.

## Why It Matters

These three building blocks prevent configuration outages, cascading container restarts, and blind spots during production deployments.
