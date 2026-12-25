# Custom MCP Server & Test-Gated Spec-to-PR Pipeline

Build the infrastructure behind reliable AI-first engineering: a workspace-isolated MCP JSON-RPC server, a deterministic spec-first context packer, and a test-gated diff auditor that prevents reward hacking.

## What You Will Build

1. **MCP Repo Tool Server (`01-mcp-repo-server`, TypeScript)**: JSON-RPC 2.0 dispatcher implementing `initialize`, `tools/list`, and `tools/call` (`read_spec`, `search_symbol`) with `isError` tool-level error isolation and path sandboxing.
2. **Spec-First Context Packer (`02-spec-context-packer`, TypeScript)**: Token-budgeted context bundler that pins specs, interfaces, and tests ahead of optional implementation files in deterministic sorted order.
3. **Test-Gated Diff Auditor (`03-test-gated-diff-auditor`, Python)**: Unified diff parser that blocks unauthorized modifications to `tests/**`, assertion deletions, and `@pytest.mark.skip` bypasses before approving a PR.

## Why It Matters

Effective AI-assisted engineering is an architectural discipline: give coding agents unambiguous specs, minimal high-signal context via standard protocols like MCP, and deterministic verification gates they cannot game.
