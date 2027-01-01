import assert from "node:assert/strict";
import { test } from "node:test";
import { zodTextFormat } from "openai/helpers/zod";
import { DEFAULT_ASSUMPTIONS, estimate } from "../lib/economics";
import { outputSize, validSize } from "../lib/photo-size";
import { checkFarmReady, checkLayout, gapCells, gardenM2, makeGrid, protectedMask, resolveOption, setKind, terrainFits, type PlanElement, type RawOption, type Relocation } from "../lib/plan";
import { groundWidth, readDroneInfo } from "../lib/drone";
import { aiAnalysis, aiContent, aiPlan, assumptionsSchema } from "../lib/schema";
import { parseNumber, unsupportedNumbers } from "../lib/text";

const grid = makeGrid(80, 120); // 16 x 24 cells of 5 x 5 m
const bare = Array.from({ length: 24 }, () => "B".repeat(16));
const terrain = setKind(bare, [[5, 5], [6, 5]], "P");
const mask = protectedMask(terrain);
const el = (type: PlanElement["type"], x: number, y: number, w = 1, h = 1, builtAreaM2 = 20): PlanElement => ({ type, label: type, x, y, w, h, builtAreaM2, reason: "" });
const check = (...e: PlanElement[]) => checkLayout(e, grid, mask, "bottom");

const good = [el("entrance", 0, 23), el("parking", 1, 22, 4, 2, 200), el("path", 0, 10, 1, 13), el("seating", 1, 10, 3, 2, 90), el("cafe", 1, 13), el("restroom", 1, 15)];

test("grid covers the farm exactly, for every allowed shape", () => {
  for (const [w, l] of [[20, 20], [80, 120], [2000, 500], [500, 2000], [37, 101]]) {
    const g = makeGrid(w, l);
    assert.ok(g.cols >= 4 && g.cols <= 24 && g.rows >= 4 && g.rows <= 24);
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

test("the farm needs crops, free space and road access", () => {
  assert.ok(checkFarmReady(bare, grid, "bottom"));
  assert.equal(checkFarmReady(terrain, grid, "bottom"), null);
  const edge = setKind(terrain, Array.from({ length: 16 }, (_, x) => [x, 23] as [number, number]), "S");
  assert.ok(checkFarmReady(edge, grid, "bottom"));
  assert.equal(checkFarmReady(edge, grid, "top"), null);
});

test("a public road outside the farm does not block the entrance", () => {
  const road = setKind(setKind(terrain, Array.from({ length: 16 }, (_, x) => [x, 23]), "O"), [[3, 22]], "O");
  assert.equal(checkFarmReady(road, grid, "bottom"), null);
  const at = (x: number, y: number) => checkLayout([el("entrance", x, y)], grid, protectedMask(road), "bottom", road).accepted.length;
  assert.deepEqual([at(0, 22), at(3, 21), at(0, 21), at(0, 23)], [1, 1, 0, 0]);
});

test("only bare ground and roads are open; anything unclear is protected", () => {
  assert.deepEqual(protectedMask(["PBRSOU"]), ["100111"]);
  assert.equal(terrainFits(["PBRSOU"], { cols: 6, rows: 1 }), true);
  assert.equal(terrainFits(["PBX"], { cols: 3, rows: 1 }), false);
});

// A 10 x 4 planted block (40 cells, so at most 6 may move).
const block = setKind(bare, Array.from({ length: 40 }, (_, i) => [3 + (i % 10), 2 + Math.floor(i / 10)] as [number, number]), "P");
const move = (p: Partial<Relocation> = {}): Relocation => ({ label: "مربع", x: 3, y: 2, w: 2, h: 2, toX: 3, toY: 8, reason: "", ...p });
const opt = (relocations: Relocation[], elements: PlanElement[]): RawOption => ({ tier: "full", summary: "", relocations, elements });
const resolve = (o: RawOption, declined?: number[]) => resolveOption(o, block, grid, "bottom", declined);

test("a move frees its old cells, protects its new ones, and the owner can decline it", () => {
  const o = opt([move()], [el("cafe", 3, 2), el("restroom", 3, 8)]);
  const yes = resolve(o);
  assert.equal(yes.movedCells, 4);
  assert.deepEqual(yes.accepted.map((e) => e.type), ["cafe"]);
  assert.match(yes.rejected[0].problems[0], /محمية/);
  const no = resolve(o, [0]);
  assert.equal(no.movedCells, 0);
  assert.equal(no.relocations[0].status, "declined");
  assert.deepEqual(no.accepted.map((e) => e.type), ["restroom"]);
  // The planted area never changes.
  const count = (m: string[]) => m.join("").split("1").length;
  assert.equal(count(yes.mask), count(no.mask));
});

test("bad moves are rejected and free nothing", () => {
  const bad = [move({ toX: 4, toY: 4 }), move({ x: 0 }), move({ toX: 15 }), move({ w: 7, h: 1 }), move({ w: 0 })];
  for (const m of bad) {
    const r = resolve(opt([m], [el("cafe", 3, 2)]));
    assert.equal(r.relocations[0].status, "rejected", JSON.stringify(m));
    assert.equal(r.accepted.length, 0);
  }
  const two = resolve(opt([move(), move({ x: 5, toX: 8 })], []));
  assert.deepEqual(two.relocations.map((r) => r.status), ["moved", "rejected"]);
});

test("existing roads connect facilities and may not be built over", () => {
  const road = setKind(bare, Array.from({ length: 23 }, (_, y) => [0, y] as [number, number]), "R");
  const r = resolveOption(opt([], [...good.filter((e) => e.type !== "path"), el("cafe", 0, 1)]), road, grid, "bottom");
  assert.match(r.rejected[0].problems[0], /طريق/);
  assert.equal(r.warnings.length, 1); // only "no new path"
});

test("ground width comes from the drone's own data", () => {
  // Minimal EXIF: IFD0 with an Exif pointer, then a 24 mm focal length.
  const v = new DataView(new ArrayBuffer(60));
  [...'Exif'].forEach((c, i) => v.setUint8(i, c.charCodeAt(0)));
  v.setUint16(6, 0x4949); v.setUint16(8, 42, true); v.setUint32(10, 8, true);
  v.setUint16(14, 1, true); v.setUint16(16, 0x8769, true); v.setUint16(18, 4, true); v.setUint32(20, 1, true); v.setUint32(24, 26, true);
  v.setUint16(32, 1, true); v.setUint16(34, 0xa405, true); v.setUint16(36, 3, true); v.setUint32(38, 1, true); v.setUint16(42, 24, true);
  const xmp = new TextEncoder().encode('drone-dji:RelativeAltitude="+50.00" drone-dji:GimbalPitchDegree="-90.00"');
  const info = readDroneInfo(new Uint8Array([...new Uint8Array(v.buffer), ...xmp]).buffer);
  assert.deepEqual(info, { altitudeM: 50, focal35: 24, pitch: -90 });
  assert.ok(Math.abs(groundWidth(info, 4000, 3000)! - 72.1) < 0.1);
  assert.equal(groundWidth({ ...info, pitch: -45 }, 4000, 3000), null);
  assert.deepEqual(readDroneInfo(new ArrayBuffer(10)), { altitudeM: null, focal35: null, pitch: null });
});

const join = (elements: PlanElement[], t = terrain, relocations: Relocation[] = []) => resolveOption({ tier: "full", summary: "", relocations, elements }, t, grid, "bottom");

test("gaps between facilities become beds, and the cost follows", () => {
  const apart = [el("entrance", 8, 23), el("path", 8, 14, 1, 9), el("seating", 9, 16, 2, 2, 100), el("cafe", 13, 16, 2, 2, 100), el("path", 9, 18, 6, 1), el("restroom", 9, 19), el("parking", 9, 22, 4, 2, 200)];
  const o = join(apart);
  const beds = o.accepted.filter((e) => e.type === "garden");
  const at = (x: number, y: number) => o.accepted.some((e) => x >= e.x && x < e.x + e.w && y >= e.y && y < e.y + e.h);
  for (const [x, y] of [[11, 16], [12, 17], [10, 19], [12, 20]]) assert.ok(at(x, y), `${x},${y}`);
  assert.ok(!at(2, 16) && !at(15, 10), "open land stays open");
  assert.deepEqual(o.warnings, []);
  assert.ok(Math.abs(gardenM2(o.accepted, grid) - beds.reduce((n, e) => n + e.w * e.h * 25, 0)) < 5.1);
  assert.ok(estimate(o.accepted, grid, DEFAULT_ASSUMPTIONS).capex > estimate(apart, grid, DEFAULT_ASSUMPTIONS).capex);
});

test("nothing is added on or right beside the crops, and a bed there is refused", () => {
  const o = join([el("seating", 3, 5, 1, 2), el("cafe", 8, 5, 1, 2), el("garden", 4, 5)]);
  for (const e of o.accepted.slice(2)) for (let x = e.x; x < e.x + e.w; x++) for (let y = e.y; y < e.y + e.h; y++) assert.ok(x < 4 || x > 7 || y < 4 || y > 6, `${x},${y}`);
  assert.match(o.rejected[0].problems[0], /ملاصق/);
});

test("a facility cut off from the paths gets one", () => {
  const o = join([...good, el("seating", 12, 12)]);
  assert.ok(!o.warnings.some((w) => /غير متصل/.test(w)), o.warnings.join());
  assert.ok(o.accepted.some((e) => e.label === "ممر وصل"));
});

test("gaps stay as they are when a single cell is too large to be a leftover", () => {
  assert.equal(gapCells(makeGrid(1000, 1000)), 0);
  assert.equal(gardenM2([el("cafe", 0, 0)], makeGrid(1000, 1000)), 0);
});

test("estimate follows its assumptions", () => {
  const a = { ...DEFAULT_ASSUMPTIONS };
  const e = estimate(good, grid, a);
  // path: 13 cells, none covered by a facility; beds: 60 + 5 + 5 m² around the buildings
  const base = 15000 + 200 * 60 + 13 * 5 * 2 * 120 + 90 * 350 + 20 * 2500 + 20 * 3500 + 20000 + 70 * 80;
  assert.ok(Math.abs(e.capex - base * 1.15) < 0.01);
  // 30 seats vs 8 cars * 3 = 24 people, 2 turns, 50%
  assert.equal(e.visitorsPerDay, 24);
  assert.equal(e.limitedBy, "parking");
  assert.equal(e.revenue, 24 * 150 * 47.5);
  assert.ok(Math.abs(estimate(good, grid, a, 4).capex - (base + 4 * 25 * 40) * 1.15) < 0.01);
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
  for (const s of [zodTextFormat(aiAnalysis(24, 18), "c"), zodTextFormat(aiPlan, "a"), zodTextFormat(aiContent, "b")]) {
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
