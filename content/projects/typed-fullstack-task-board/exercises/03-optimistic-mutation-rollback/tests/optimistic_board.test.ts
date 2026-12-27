import assert from "node:assert/strict";
import test from "node:test";
import {
  applyOptimisticUpdate,
  createBoardClientState,
  reconcileMutationSuccess,
  rollbackMutationFailure,
} from "../starter/optimistic_board.ts";

test("optimistic update reconciles server version and rolls back cleanly on failure", () => {
  let state = createBoardClientState([
    { id: "t1", title: "Ship search", status: "todo", version: 1 },
  ]);

  state = applyOptimisticUpdate(state, "m1", "t1", { status: "in_progress" });
  assert.equal(state.tasks[0]?.status, "in_progress");
  assert.equal(state.pending.length, 1);

  state = reconcileMutationSuccess(state, "m1", {
    id: "t1",
    title: "Ship search",
    status: "in_progress",
    version: 2,
  });
  assert.equal(state.pending.length, 0);
  assert.equal(state.tasks[0]?.version, 2);

  state = applyOptimisticUpdate(state, "m2", "t1", { status: "done" });
  assert.equal(state.tasks[0]?.status, "done");

  state = rollbackMutationFailure(state, "m2", "412 Conflict: task modified remotely");
  assert.equal(state.pending.length, 0);
  assert.equal(state.tasks[0]?.status, "in_progress");
  assert.equal(state.tasks[0]?.version, 2);
  assert.equal(state.errorBanner, "412 Conflict: task modified remotely");
});

test("out-of-order failure or stale success does not clobber newer pending edit", () => {
  let state = createBoardClientState([
    { id: "t1", title: "Original", status: "todo", version: 1 },
  ]);

  state = applyOptimisticUpdate(state, "m1", "t1", { title: "Draft 1" });
  state = applyOptimisticUpdate(state, "m2", "t1", { title: "Draft 2", status: "in_progress" });
  assert.equal(state.tasks[0]?.title, "Draft 2");

  // m1 fails first while m2 is still in flight -> must keep Draft 2 and show errorBanner
  state = rollbackMutationFailure(state, "m1", "m1 timed out");
  assert.equal(state.tasks[0]?.title, "Draft 2");
  assert.equal(state.tasks[0]?.status, "in_progress");
  assert.equal(state.errorBanner, "m1 timed out");
  assert.equal(state.pending.length, 1);

  // m2 succeeds -> reconciles cleanly
  state = reconcileMutationSuccess(state, "m2", {
    id: "t1",
    title: "Draft 2",
    status: "in_progress",
    version: 2,
  });
  assert.equal(state.pending.length, 0);
  assert.equal(state.tasks[0]?.version, 2);
});
