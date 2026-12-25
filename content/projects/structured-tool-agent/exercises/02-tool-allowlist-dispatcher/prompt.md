# Typed Tool Registry & Workspace Security Guardrails

Implement a typed allowlist tool dispatcher enforcing workspace path sandboxing and approval gates for mutating actions.

## Expected Behavior

- `safe_resolve_path(workspace_root, rel_path)` resolves both paths and raises `SecurityPolicyError` if `rel_path` is absolute or resolves outside `workspace_root`.
- `ToolRegistry` registers named tools via `register(name, schema_cls, handler, *, requires_approval=False)`.
- `dispatch(tool_name, raw_args, *, approval_fn=None)`:
  - Raises `UnknownToolError` if `tool_name` is not in the explicit registry map.
  - Validates `raw_args` against `schema_cls` (raising `ValidationError` on invalid arguments).
  - If `requires_approval` is `True`, invokes `approval_fn(tool_name, validated_args)` and raises `ApprovalDeniedError` if missing or `False`.
  - Executes `handler(validated_args)` and returns its result.
