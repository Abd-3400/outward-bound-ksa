import { test } from "node:test";
import assert from "node:assert/strict";
import { isOverdue, weightedProgress, COURSE_NEXT } from "../../src/lib/ops/labels";

test("overdue is derived from the due date and status", () => {
  assert.equal(isOverdue({ due_date: "2026-01-01", status: "in_progress" }, "2026-01-02"), true);
  assert.equal(isOverdue({ due_date: "2026-01-02", status: "in_progress" }, "2026-01-02"), false);
  assert.equal(isOverdue({ due_date: "2026-01-01", status: "completed" }, "2026-01-02"), false);
  assert.equal(isOverdue({ due_date: "2026-01-01", status: "cancelled" }, "2026-01-02"), false);
  assert.equal(isOverdue({ due_date: null, status: "blocked" }, "2026-01-02"), false);
});

test("weighted progress ignores cancelled tasks and uses weights", () => {
  assert.equal(weightedProgress([]), 0);
  assert.equal(weightedProgress([{ weight: 3, progress_percent: 100, status: "completed" }, { weight: 1, progress_percent: 0, status: "not_started" }]), 75);
  assert.equal(weightedProgress([{ weight: 1, progress_percent: 50, status: "in_progress" }, { weight: 5, progress_percent: 0, status: "cancelled" }]), 50);
});

test("phase 2 course moves never reach GO without the readiness gate", () => {
  for (const next of Object.values(COURSE_NEXT)) assert.ok(!next!.includes("go") && !next!.includes("in_progress"));
});
