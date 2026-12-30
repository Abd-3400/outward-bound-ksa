import assert from "node:assert/strict";
import { test } from "node:test";
import { zodTextFormat } from "openai/helpers/zod";
import { DEFAULT_ASSUMPTIONS, estimate } from "../lib/economics";
import { outputSize, validSize } from "../lib/photo-size";
import { checkFarmReady, checkLayout, countProtected, emptyMask, makeGrid, setCells, type PlanElement } from "../lib/plan";
import { aiContent, aiPlan, assumptionsSchema } from "../lib/schema";
import { parseNumber, unsupportedNumbers } from "../lib/text";

const grid = makeGrid(80, 120); // 16 x 24 cells of 5 x 5 m
const mask = setCells(emptyMask(grid.cols, grid.rows), [[5, 5], [6, 5]], true);
const el = (type: PlanElement["type"], x: number, y: number, w = 1, h = 1, builtAreaM2 = 20): PlanElement => ({ type, label: type, x, y, w, h, builtAreaM2, reason: "" });
const check = (...e: PlanElement[]) => checkLayout(e, grid, mask, "bottom");

const good = [el("entrance", 0, 23), el("parking", 1, 22, 4, 2, 200), el("path", 0, 10, 1, 13), el("seating", 1, 10, 3, 2, 90), el("cafe", 1, 13), el("restroom", 1, 15)];

test("grid covers the farm exactly, for every allowed shape", () => {
  for (const [w, l] of [[20, 20], [80, 120], [2000, 500], [500, 2000], [37, 101]]) {
    const g = makeGrid(w, l);
    assert.ok(g.cols >= 4 && g.cols <= 16 && g.rows >= 4 && g.rows <= 24);
    assert.ok(Math.abs(g.cols * g.cellW - w) < 1e-6 && Math.abs(g.rows * g.cellH - l) < 1e-6);
    assert.ok(g.cellW / g.cellH < 1.3 && g.cellH / g.cellW < 1.3, `${w}x${l}`);
  }
});

test("a valid layout passes with no warnings", () => {
  const r = check(...good);
  assert.equal(r.accepted.length, 6);
  assert.deepEqual([r.rejected, r.warnings], [[], []]);
});

test("anything touching a protected cell is rejected, paths included", () => {
  for (const e of [el("cafe", 6, 5), el("seating", 3, 3, 3, 3), el("path", 5, 0, 1, 24)]) {
    const r = check(e);
    assert.equal(r.accepted.length, 0);
    assert.match(r.rejected[0].problems[0], /محمية/);
  }
  assert.equal(check(el("cafe", 7, 5)).accepted.length, 1);
});

test("out of bounds, fractional, overlapping and oversized elements are rejected", () => {
  assert.equal(check(el("cafe", 15, 0, 2, 1)).accepted.length, 0);
  assert.equal(check(el("cafe", -1, 0)).accepted.length, 0);
  assert.equal(check(el("cafe", 0.5, 0)).accepted.length, 0);
  assert.equal(check(el("cafe", 0, 0, 0, 1)).accepted.length, 0);
  assert.equal(check(el("cafe", 0, 0), el("restroom", 0, 0)).accepted.length, 1);
  assert.equal(check(el("cafe", 0, 0, 1, 1, 26)).accepted.length, 0);
  assert.equal(check(el("entrance", 0, 0)).accepted.length, 0);
});

test("missing and disconnected facilities are reported", () => {
  assert.match(check(...good.filter((e) => e.type !== "cafe")).warnings[0], /مقهى/);
  const r = check(...good, el("seating", 12, 2));
  assert.equal(r.warnings.length, 1);
  assert.match(r.warnings[0], /غير متصل/);
});

test("the farm needs a protected area, free space and road access", () => {
  const blank = emptyMask(grid.cols, grid.rows);
  assert.ok(checkFarmReady(blank, grid, "bottom"));
  assert.equal(checkFarmReady(mask, grid, "bottom"), null);
  const edge = setCells(blank, Array.from({ length: 16 }, (_, x) => [x, 23] as [number, number]), true);
  assert.equal(countProtected(edge), 16);
  assert.ok(checkFarmReady(edge, grid, "bottom"));
  assert.equal(checkFarmReady(edge, grid, "top"), null);
});

test("estimate follows its assumptions", () => {
  const a = { ...DEFAULT_ASSUMPTIONS };
  const e = estimate(good, grid, a);
  // path: 13 cells, none covered by a facility
  const base = 15000 + 200 * 60 + 13 * 5 * 2 * 120 + 90 * 350 + 20 * 2500 + 20 * 3500 + 20000;
  assert.ok(Math.abs(e.capex - base * 1.15) < 0.01);
  // 30 seats vs 8 cars * 3 = 24 people, 2 turns, 50%
  assert.equal(e.visitorsPerDay, 24);
  assert.equal(e.limitedBy, "parking");
  assert.equal(e.revenue, 24 * 150 * 47.5);
  assert.equal(estimate(good, grid, { ...a, occupancy: 0 }).paybackYears, null);
  assert.equal(estimate(good, grid, { ...a, seatM2: 0 }).visitorsPerDay, 0);
});

test("photo sizes satisfy the image model's limits", () => {
  for (const [w, h] of [[4032, 3024], [3024, 4032], [1080, 1080], [9000, 1000], [300, 4000]]) {
    const s = outputSize(w, h);
    assert.ok(validSize(s.width, s.height), JSON.stringify(s));
  }
  assert.equal(validSize(1000, 1000), false);
});

test("Arabic numerals parse, and invented numbers are caught", () => {
  assert.equal(parseNumber("١٢٠٫٥"), 120.5);
  assert.equal(parseNumber("250,000"), 250000);
  assert.equal(parseNumber("abc"), null);
  assert.equal(parseNumber(""), null);
  assert.deepEqual(unsupportedNumbers("رسم ٣٥ ريالاً و5000 زائر", "رسم 35"), ["5000"]);
});

test("schemas are accepted by Structured Outputs in strict mode", () => {
  for (const s of [zodTextFormat(aiPlan, "a"), zodTextFormat(aiContent, "b")]) {
    assert.equal(s.strict, true);
    const walk = (n: any) => {
      if (n?.type === "object") {
        assert.equal(n.additionalProperties, false);
        assert.deepEqual([...n.required].sort(), Object.keys(n.properties).sort());
      }
      if (n && typeof n === "object") Object.values(n).forEach(walk);
    };
    walk(s.schema);
  }
  assert.ok(assumptionsSchema.safeParse(DEFAULT_ASSUMPTIONS).success);
  assert.ok(!assumptionsSchema.safeParse({ ...DEFAULT_ASSUMPTIONS, occupancy: 500 }).success);
});
