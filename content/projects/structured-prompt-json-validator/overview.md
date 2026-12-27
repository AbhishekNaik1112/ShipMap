# Structured Prompt & JSON Output Validator

Build the three foundational guardrails every reliable Gen AI application needs before calling tools or indexing documents: safe prompt separation, strict JSON output parsing/repair feedback, and deterministic context-window budgeting.

## What You Will Build

1. **Injection-Resistant Prompt Renderer (`01-prompt-template-renderer`)**: Separate `system` instructions from `user` payloads, perform single-pass placeholder substitution, and escape delimiter tag breakouts.
2. **Fenced JSON Extraction & Pydantic Validator (`02-json-fence-repair-validator`)**: Unwrap Markdown code fences or balanced JSON blocks and produce field-level validation feedback using Pydantic v2 `extra="forbid"`.
3. **Deterministic Token Budgeter (`03-token-budget-truncator`)**: Reserve output tokens, guarantee pinned blocks fit (raising `BudgetExceededError` otherwise), and drop lowest-priority optional blocks first.

## Why It Matters

Unstructured LLM text breaks downstream code quickly, and naive string interpolation mixes user data with instructions. Mastering these three beginner primitives prepares you for grounded hybrid RAG and structured tool agents in Track 05.
