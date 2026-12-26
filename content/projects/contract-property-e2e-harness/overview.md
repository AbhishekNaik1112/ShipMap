# OpenAPI Contract, Property-Based & Resilient E2E Test Harness

Build a three-layer SDET verification harness that catches API contract drift, shrinks random edge-case failures, and eliminates E2E network flake.

## What You Will Build

1. **OpenAPI Schema Contract Checker (`01-openapi-schema-contract-checker`)**: Recursive OpenAPI 3.1 / JSON Schema validator resolving `$ref` components, media types, and `additionalProperties: false`.
2. **Property-Based Invariant Fuzzer (`02-property-based-invariant-fuzzer`)**: Seeded PRNG generator and greedy counterexample shrinker in pure Python stdlib.
3. **Resilient HAR Network Mock Router (`03-resilient-network-mock-har`)**: Canonical URL-matching HAR replay router in TypeScript supporting sequential responses and fail-closed unmatched errors.

## Why It Matters

Status-200 smoke checks miss schema drift, hand-written unit examples miss boundary combinations, and live upstream E2E dependencies make CI flaky. These three harnesses make automated quality gates deterministic.
