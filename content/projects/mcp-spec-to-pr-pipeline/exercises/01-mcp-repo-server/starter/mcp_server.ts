import * as path from "node:path";

export interface JsonRpcRequest {
  jsonrpc: "2.0";
  id: string | number;
  method: string;
  params?: Record<string, unknown>;
}

export interface JsonRpcResponse {
  jsonrpc: "2.0";
  id: string | number;
  result?: unknown;
  error?: { code: number; message: string };
}

export function resolveInsideWorkspace(workspaceRoot: string, relPath: string): string {
  const root = path.resolve(workspaceRoot);
  const resolved = path.resolve(root, relPath);
  const rel = path.relative(root, resolved);
  if (rel.startsWith("..") || path.isAbsolute(rel)) {
    throw new Error(`Path escapes workspace root: ${relPath}`);
  }
  return resolved;
}

export async function handleJsonRpc(
  req: JsonRpcRequest,
  workspaceRoot: string,
): Promise<JsonRpcResponse> {
  void req;
  void workspaceRoot;
  throw new Error("Implement handleJsonRpc for initialize, tools/list, and tools/call");
}
