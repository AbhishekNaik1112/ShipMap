import assert from "node:assert/strict";
import test from "node:test";
import { auditPageOutline } from "../starter/landmark_audit.ts";
import type { PageOutlineInput } from "../starter/landmark_audit.ts";

test("well-structured semantic outline passes with zero issues", () => {
  const validPage: PageOutlineInput = {
    skipLink: { href: "#main-content", label: "Skip to main content" },
    landmarks: [
      { tag: "header" },
      { tag: "nav", ariaLabel: "Primary" },
      { tag: "nav", ariaLabel: "Track Sidebar" },
      { tag: "main", id: "main-content" },
      { tag: "footer" },
    ],
    headings: [
      { level: 1, text: "Settings" },
      { level: 2, text: "Profile" },
      { level: 3, text: "Avatar" },
      { level: 2, text: "Notifications" },
    ],
  };

  const result = auditPageOutline(validPage);
  assert.equal(result.passed, true);
  assert.deepEqual(result.issues, []);
});

test("catches broken skip link, duplicate unlabeled navs, multiple h1s, and skipped heading level", () => {
  const brokenPage: PageOutlineInput = {
    skipLink: { href: "#missing-target", label: "Skip to content" },
    landmarks: [
      { tag: "nav", ariaLabel: "Navigation" },
      { tag: "nav" },
      { tag: "main", id: "main-content" },
    ],
    headings: [
      { level: 1, text: "Hero" },
      { level: 3, text: "Skipped h2" },
      { level: 1, text: "Second h1" },
    ],
  };

  const result = auditPageOutline(brokenPage);
  assert.equal(result.passed, false);
  const codes = result.issues.map((i) => i.code);
  assert.ok(codes.includes("BROKEN_SKIP_TARGET"));
  assert.ok(codes.includes("DUPLICATE_NAV_UNLABELED"));
  assert.ok(codes.includes("HEADING_LEVEL_SKIPPED"));
  assert.ok(codes.includes("MULTIPLE_H1"));
});

test("catches missing skip link, invalid main count, and missing h1", () => {
  const result = auditPageOutline({
    skipLink: null,
    landmarks: [{ tag: "header" }, { tag: "main" }, { tag: "main" }],
    headings: [{ level: 2, text: "Subheading without h1" }],
  });

  assert.equal(result.passed, false);
  const codes = result.issues.map((i) => i.code);
  assert.ok(codes.includes("MISSING_SKIP_LINK"));
  assert.ok(codes.includes("MAIN_COUNT_INVALID"));
  assert.ok(codes.includes("MISSING_H1"));
});
