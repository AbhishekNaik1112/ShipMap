import assert from "node:assert/strict";
import test from "node:test";
import { getFieldAriaProps, validateSignupForm } from "../starter/form_validation.ts";

test("valid signup form returns clean summary and non-invalid aria props", () => {
  const summary = validateSignupForm({
    fullName: "  Ada Lovelace  ",
    email: "ada@example.org",
    role: "engineer",
  });

  assert.equal(summary.isValid, true);
  assert.deepEqual(summary.errors, []);
  assert.equal(summary.firstInvalidFieldId, null);
  assert.equal(summary.summaryBannerId, null);
  assert.equal(summary.liveAnnouncement, "");

  assert.deepEqual(getFieldAriaProps("email", "email-hint", summary, true), {
    id: "email",
    "aria-invalid": "false",
    "aria-describedby": "email-hint",
  });
});

test("invalid fields produce ordered errors, summary target, and merged aria-describedby only after submit", () => {
  const summary = validateSignupForm({
    fullName: "A",
    email: "not-an-email",
    role: "admin",
  });

  assert.equal(summary.isValid, false);
  assert.equal(summary.errors.length, 3);
  assert.equal(summary.firstInvalidFieldId, "fullName");
  assert.equal(summary.summaryBannerId, "signup-error-summary");
  assert.equal(summary.liveAnnouncement, "3 errors found. Fix fullName first.");

  // Before submission, field stays aria-invalid="false" without errorId
  assert.deepEqual(getFieldAriaProps("email", "email-hint", summary, false), {
    id: "email",
    "aria-invalid": "false",
    "aria-describedby": "email-hint",
  });

  // After submission, hintId and errorId are both preserved
  assert.deepEqual(getFieldAriaProps("email", "email-hint", summary, true), {
    id: "email",
    "aria-invalid": "true",
    "aria-describedby": "email-hint email-error",
  });

  assert.deepEqual(getFieldAriaProps("role", null, summary, true), {
    id: "role",
    "aria-invalid": "true",
    "aria-describedby": "role-error",
  });
});

test("single error uses singular live announcement wording", () => {
  const summary = validateSignupForm({
    fullName: "Grace Hopper",
    email: "grace-at-navy",
    role: "manager",
  });

  assert.equal(summary.isValid, false);
  assert.equal(summary.errors.length, 1);
  assert.equal(summary.firstInvalidFieldId, "email");
  assert.equal(summary.liveAnnouncement, "1 error found. Fix email first.");
});
