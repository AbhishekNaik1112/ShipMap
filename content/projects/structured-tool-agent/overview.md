# Structured Tool-Using Agent with Guardrails

Build a deterministic, testable tool-using agent controller that validates model outputs against closed schemas, sandboxes tool invocations behind explicit allowlists, and enforces step/token/repetition budgets.

## What You Will Build

1. **Strict Schema Extractor (`01-strict-schema-extractor`)**: Markdown-fence-tolerant JSON extractor paired with Pydantic v2 validation (`extra="forbid"`) and targeted validation-error retry repair.
2. **Typed Tool Allowlist Dispatcher (`02-tool-allowlist-dispatcher`)**: Static tool registry with `Path.resolve().is_relative_to(root)` workspace isolation and explicit approval gating for mutating tools.
3. **Bounded ReAct Loop (`03-bounded-react-loop`)**: State machine enforcing `max_steps`, `max_tokens`, duplicate `(tool, args)` stall detection, and typed `AgentResult` traces.

## Why It Matters

Unvalidated JSON parsing and unguarded `while True` loops are the top failure modes of production AI agents. Engineering explicit schema boundaries, policy gates, and deterministic loop budgets makes agent behavior testable in CI without live LLM flakiness.
