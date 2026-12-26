import assert from "node:assert/strict";
import test from "node:test";
import {
  OptimisticIssueStore,
  formatSseFrame,
  replaySince,
  type IssueEvent,
} from "../starter/sse_sync.ts";

const sampleEvents: IssueEvent[] = [
  {
    seq: 3,
    eventType: "issue.closed",
    issueId: "iss-1",
    payload: { status: "closed" },
  },
  {
    seq: 1,
    eventType: "issue.created",
    issueId: "iss-1",
    payload: { title: "Fix RBAC leak", status: "open" },
  },
  {
    seq: 2,
    eventType: "issue.updated",
    issueId: "iss-1",
    clientMutationId: "mut-1",
    payload: { title: "Fix tenant RBAC leak" },
  },
];

test("formatSseFrame and replaySince produce valid ordered SSE resumption", () => {
  const frame = formatSseFrame(sampleEvents[1]);
  assert.equal(
    frame,
    `id: 1\nevent: issue.created\ndata: ${JSON.stringify(sampleEvents[1])}\n\n`,
  );

  assert.deepEqual(
    replaySince(sampleEvents, null).map((e) => e.seq),
    [1, 2, 3],
  );
  assert.deepEqual(
    replaySince(sampleEvents, "1").map((e) => e.seq),
    [2, 3],
  );
  assert.deepEqual(replaySince(sampleEvents, 3), []);
  assert.throws(() => replaySince(sampleEvents, "-5"), /invalid/i);
  assert.throws(() => replaySince(sampleEvents, "abc"), /invalid/i);
});

test("OptimisticIssueStore reconciles matching mutation and deduplicates stale seq", () => {
  const store = new OptimisticIssueStore();
  assert.equal(store.reconcileServerEvent(sampleEvents[1]), true);

  const optimistic = store.applyOptimistic("iss-1", "mut-1", {
    title: "Fix tenant RBAC leak",
  });
  assert.equal(optimistic.pendingMutationId, "mut-1");
  assert.equal(optimistic.title, "Fix tenant RBAC leak");

  // Duplicate seq 1 must be ignored
  assert.equal(store.reconcileServerEvent(sampleEvents[1]), false);

  // Server confirmation clears pendingMutationId
  assert.equal(store.reconcileServerEvent(sampleEvents[2]), true);
  const confirmed = store.getIssue("iss-1");
  assert.equal(confirmed?.lastSeq, 2);
  assert.equal(confirmed?.pendingMutationId, undefined);
  assert.equal(store.rollbackOptimistic("mut-1"), false);
});

test("OptimisticIssueStore rolls back unconfirmed mutations cleanly", () => {
  const store = new OptimisticIssueStore();
  store.reconcileServerEvent(sampleEvents[1]);

  store.applyOptimistic("iss-1", "mut-fail", {
    title: "Temporary bad edit",
    status: "closed",
  });
  assert.equal(store.getIssue("iss-1")?.status, "closed");

  assert.equal(store.rollbackOptimistic("mut-fail"), true);
  const restored = store.getIssue("iss-1");
  assert.equal(restored?.title, "Fix RBAC leak");
  assert.equal(restored?.status, "open");
  assert.equal(restored?.pendingMutationId, undefined);
});
