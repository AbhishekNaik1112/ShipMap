import assert from "node:assert/strict";
import test from "node:test";
import {
  assertAuthorized,
  evaluateAccess,
  filterVisibleIssues,
  type Action,
  type ActorContext,
  type IssueResource,
  type Role,
} from "../starter/rbac_guard.ts";

const issueAlpha: IssueResource = {
  id: "iss-1",
  tenantId: "tenant-a",
  authorId: "user-1",
  locked: false,
};

const lockedIssueAlpha: IssueResource = {
  id: "iss-2",
  tenantId: "tenant-a",
  authorId: "user-1",
  locked: true,
};

const issueBeta: IssueResource = {
  id: "iss-3",
  tenantId: "tenant-b",
  authorId: "user-1",
  locked: false,
};

test("cross-tenant access fails closed with 404 even for owner role", () => {
  const ownerA: ActorContext = { userId: "user-1", tenantId: "tenant-a", role: "owner" };
  const decision = evaluateAccess(ownerA, "issue:read", issueBeta);
  assert.equal(decision.allowed, false);
  assert.equal(decision.statusCode, 404);
  assert.throws(() => assertAuthorized(ownerA, "issue:delete", issueBeta), /\[404\]/);
});

test("member can update own unlocked issue but not foreign or locked issues", () => {
  const member1: ActorContext = { userId: "user-1", tenantId: "tenant-a", role: "member" };
  const member2: ActorContext = { userId: "user-2", tenantId: "tenant-a", role: "member" };

  assert.equal(evaluateAccess(member1, "issue:update", issueAlpha).allowed, true);
  assert.equal(evaluateAccess(member1, "issue:update", lockedIssueAlpha).statusCode, 403);
  assert.equal(evaluateAccess(member2, "issue:update", issueAlpha).statusCode, 403);
  assert.equal(evaluateAccess(member1, "issue:delete", issueAlpha).statusCode, 403);
});

test("admin moderates tenant issues while only owner manages billing", () => {
  const adminA: ActorContext = { userId: "admin-1", tenantId: "tenant-a", role: "admin" };
  const ownerA: ActorContext = { userId: "owner-1", tenantId: "tenant-a", role: "owner" };

  assert.equal(evaluateAccess(adminA, "issue:delete", lockedIssueAlpha).allowed, true);
  assert.equal(evaluateAccess(adminA, "billing:manage", issueAlpha).statusCode, 403);
  assert.equal(evaluateAccess(ownerA, "billing:manage", issueAlpha).allowed, true);
});

test("unknown roles/actions fail closed and filterVisibleIssues isolates tenant data", () => {
  const badActor = {
    userId: "u-9",
    tenantId: "tenant-a",
    role: "superuser" as Role,
  };
  assert.equal(evaluateAccess(badActor, "issue:read", issueAlpha).allowed, false);
  assert.equal(
    evaluateAccess(
      { userId: "u-1", tenantId: "tenant-a", role: "owner" },
      "issue:admin" as Action,
      issueAlpha,
    ).allowed,
    false,
  );

  const visible = filterVisibleIssues(
    { userId: "u-1", tenantId: "tenant-a", role: "viewer" },
    [issueAlpha, issueBeta, lockedIssueAlpha],
  );
  assert.deepEqual(
    visible.map((item) => item.id),
    ["iss-1", "iss-2"],
  );
});
