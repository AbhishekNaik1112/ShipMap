# Risk-Based Unit, Fixture & API Smoke Test Suite

Good test automation is fast, deterministic, and checks what actually breaks in production. Before tackling OpenAPI schema fuzzers and browser HAR mocking, SDETs master risk prioritization, hermetic test state, and strict API smoke assertions.

## What You Will Build

1. **Risk-Matrix Test Prioritizer (`01-risk-matrix-test-prioritizer`)**: Score test cases by `impact × likelihood`, bucket them into `P0-smoke`, `P1-regression`, and `P2-nightly` tiers, and pack fast smoke suites under a duration cap.
2. **Hermetic Fixture Factory (`02-hermetic-fixture-factory`)**: Build isolated test-data factories with controllable clocks, deep-copied defaults, and guaranteed LIFO teardown cleanup.
3. **API Smoke Contract Assertions (`03-api-smoke-contract-assertions`)**: Validate HTTP status codes, case-insensitive `Content-Type` headers, and exact JSON field types so false HTTP 200 responses never pass unnoticed.

## Why It Matters

Flaky shared fixtures and superficial `status == 200` checks erode trust in CI pipelines. These three patterns keep automated test suites fast, reproducible, and honest.
