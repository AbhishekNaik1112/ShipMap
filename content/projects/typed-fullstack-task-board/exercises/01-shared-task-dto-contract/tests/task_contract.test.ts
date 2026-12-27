import assert from "node:assert/strict";
import test from "node:test";
import { canTransitionTaskStatus, parseCreateTaskDto } from "../starter/task_contract.ts";

test("parseCreateTaskDto normalizes valid payload and defaults tags", () => {
  const res = parseCreateTaskDto({
    title: "  Wire search params  ",
    priority: "high",
  });
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.deepEqual(res.data, {
      title: "Wire search params",
      priority: "high",
      tags: [],
    });
  }
});

test("parseCreateTaskDto rejects unknown keys, bad priority, and invalid tags", () => {
  const res = parseCreateTaskDto({
    title: "X",
    priority: "urgent",
    tags: ["", "API"],
    extraField: 123,
  });
  assert.equal(res.ok, false);
  if (!res.ok) {
    const fields = new Set(res.errors.map((e) => e.field));
    assert.ok(fields.has("title"));
    assert.ok(fields.has("priority"));
    assert.ok(fields.has("tags"));
    assert.ok(fields.has("extraField"));
  }

  const nonObject = parseCreateTaskDto(["bad"]);
  assert.equal(nonObject.ok, false);
});

test("canTransitionTaskStatus enforces workflow edges strictly", () => {
  assert.equal(canTransitionTaskStatus("todo", "in_progress"), true);
  assert.equal(canTransitionTaskStatus("in_progress", "done"), true);
  assert.equal(canTransitionTaskStatus("in_progress", "todo"), true);
  assert.equal(canTransitionTaskStatus("done", "in_progress"), true);

  assert.equal(canTransitionTaskStatus("todo", "done"), false);
  assert.equal(canTransitionTaskStatus("done", "todo"), false);
  assert.equal(canTransitionTaskStatus("todo", "todo"), false);
});
