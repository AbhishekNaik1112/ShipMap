# MCP JSON-RPC Repo Tool Router (TypeScript)

Implement a TypeScript MCP JSON-RPC 2.0 request router exposing `read_spec` and `search_symbol` safely over a workspace directory.

## Expected Behavior

- `handleJsonRpc(request, workspaceRoot)` handles:
  - `initialize`: returns `protocolVersion`, `capabilities: { tools: {} }`, and `serverInfo`.
  - `tools/list`: returns tool descriptors for `read_spec` and `search_symbol` with valid JSON Schema `inputSchema`.
  - `tools/call`: validates arguments, enforces workspace containment (`path.resolve` inside `workspaceRoot`), and returns `{ content: [{ type: "text", text }], isError: boolean }`.
  - Unknown methods: returns JSON-RPC error `{ code: -32601, message: ... }`.
- Never write diagnostic text to `stdout`; keep the router pure and return response objects directly.
