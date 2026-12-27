import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_BOARD_FILTER,
  applyBoardFilters,
  parseFilterQuery,
  serializeFilterQuery,
} from "../starter/filter_query.ts";
import type { FilterableTask } from "../starter/filter_query.ts";

test("parseFilterQuery normalizes invalid values safely to defaults", () => {
  assert.deepEqual(parseFilterQuery(""), DEFAULT_BOARD_FILTER);

  const parsed = parseFilterQuery("?q=%20auth%20&status=bogus&priority=high&sort=invalid&page=-3");
  assert.deepEqual(parsed, {
    q: "auth",
    status: "all",
    priority: "high",
    sort: "updated_desc",
    page: 1,
  });
});

test("serializeFilterQuery omits defaults and sorts keys canonically", () => {
  assert.equal(serializeFilterQuery(DEFAULT_BOARD_FILTER), "");
  assert.equal(serializeFilterQuery({ q: "   ", page: 0, status: "all" }), "");

  const qs = serializeFilterQuery({
    status: "in_progress",
    q: "  cache ",
    page: 2,
    priority: "all",
  });
  assert.equal(qs, "?page=2&q=cache&status=in_progress");
  assert.deepEqual(parseFilterQuery(qs), {
    q: "cache",
    status: "in_progress",
    priority: "all",
    sort: "updated_desc",
    page: 2,
  });
});

test("applyBoardFilters filters and sorts without mutating input array", () => {
  const tasks: FilterableTask[] = [
    { id: "t2", title: "Build cache TTL", status: "todo", priority: "low", updatedAt: 10 },
    { id: "t1", title: "Audit auth headers", status: "in_progress", priority: "high", updatedAt: 20 },
    { id: "t3", title: "Add auth tests", status: "in_progress", priority: "medium", updatedAt: 30 },
  ];

  const byUpdated = applyBoardFilters(tasks, {
    ...DEFAULT_BOARD_FILTER,
    q: "AUTH",
    status: "in_progress",
    sort: "updated_desc",
  });
  assert.deepEqual(
    byUpdated.map((t) => t.id),
    ["t3", "t1"]
  );

  const byPriority = applyBoardFilters(tasks, {
    ...DEFAULT_BOARD_FILTER,
    sort: "priority_desc",
  });
  assert.deepEqual(
    byPriority.map((t) => t.id),
    ["t1", "t3", "t2"]
  );
  // Input order preserved
  assert.deepEqual(
    tasks.map((t) => t.id),
    ["t2", "t1", "t3"]
  );
});
