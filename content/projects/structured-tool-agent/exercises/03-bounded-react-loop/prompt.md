# Bounded ReAct Loop & Repeat-Stall Detection

Build a deterministic ReAct agent state machine with step budgets, token budgets, repeat-call detection, and typed execution traces.

## Expected Behavior

- Each model turn returns `ModelTurn(action_type="tool_call" | "final_answer", tool_name=..., tool_args=..., answer=..., tokens_used=...)`.
- Track cumulative `tokens_used` and step index. Before executing a step:
  - If `steps >= max_steps`, return `AgentResult(status="max_steps", ...)`.
  - If `total_tokens > max_tokens`, return `AgentResult(status="budget_exceeded", ...)`.
- Compute a canonical fingerprint `(tool_name, json.dumps(tool_args, sort_keys=True))`. If the exact same call repeats `repeat_limit` consecutive times, stop and return `AgentResult(status="repeated_call", ...)`.
- Record every executed tool call and observation into `AgentResult.trace` regardless of termination reason.
