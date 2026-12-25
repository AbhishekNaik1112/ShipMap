import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import test from "node:test";
import { handleJsonRpc } from "../starter/mcp_server.ts";

test("tools/list returns MCP tool descriptors with inputSchema", async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "shipmap-mcp-"));
  try {
    writeFileSync(path.join(dir, "SPEC.md"), "# Auth Spec\nToken TTL is 900s.\n", "utf8");
    const listResp = await handleJsonRpc({ jsonrpc: "2.0", id: 1, method: "tools/list" }, dir);
    assert.ok(listResp.result);
    const result = listResp.result as { tools: Array<{ name: string; inputSchema: unknown }> };
    assert.ok(result.tools.some((tool) => tool.name === "read_spec"));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("tools/call rejects path traversal with isError: true", async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "shipmap-mcp-"));
  try {
    const traversalResp = await handleJsonRpc(
      {
        jsonrpc: "2.0",
        id: 2,
        method: "tools/call",
        params: { name: "read_spec", arguments: { path: "../../etc/passwd" } },
      },
      dir,
    );
    const toolResult = traversalResp.result as { isError: boolean };
    assert.equal(toolResult.isError, true);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("unknown JSON-RPC method returns -32601 error code", async () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), "shipmap-mcp-"));
  try {
    const badMethod = await handleJsonRpc({ jsonrpc: "2.0", id: 3, method: "unknown/op" }, dir);
    assert.equal(badMethod.error?.code, -32601);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
