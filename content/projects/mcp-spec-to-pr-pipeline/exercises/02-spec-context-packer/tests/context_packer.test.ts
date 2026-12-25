import assert from "node:assert/strict";
import test from "node:test";
import { BudgetExceededError, packContext } from "../starter/context_packer.ts";
import type { ContextFile } from "../starter/context_packer.ts";

test("packContext pins specs and tests ahead of optional implementation files", () => {
  const inputs: ContextFile[] = [
    { path: "src/b.ts", role: "impl", content: "x".repeat(400), relevanceScore: 0.9 },
    { path: "src/a.ts", role: "impl", content: "y".repeat(400), relevanceScore: 0.2 },
    { path: "SPEC.md", role: "spec", content: "z".repeat(80) },
    { path: "tests/auth.test.ts", role: "test", content: "t".repeat(80) },
  ];

  const packed = packContext(inputs, 160);
  assert.deepEqual(
    packed.files.map((f) => f.path),
    ["SPEC.md", "tests/auth.test.ts", "src/b.ts"],
  );
  assert.deepEqual(packed.droppedPaths, ["src/a.ts"]);
});

test("packContext throws BudgetExceededError when pinned files exceed maxTokens", () => {
  const inputs: ContextFile[] = [
    { path: "SPEC.md", role: "spec", content: "z".repeat(80) },
    { path: "tests/auth.test.ts", role: "test", content: "t".repeat(80) },
  ];

  assert.throws(() => packContext(inputs, 10), BudgetExceededError);
});
