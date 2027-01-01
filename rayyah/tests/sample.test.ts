import assert from "node:assert/strict";
import { test } from "node:test";
import { EMPTY, HOUSE, PATH_WIDTH, PLANTED, SHAPES, type Point } from "../lib/sample";

const inside = ([x, y]: Point, poly: Point[]) =>
  poly.reduce((hit, [ax, ay], i) => {
    const [bx, by] = poly[(i + 1) % poly.length];
    return ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax ? !hit : hit;
  }, false);

/** Points every half unit over each facility, path width included. */
function* footprint() {
  for (const s of SHAPES) {
    if (s.type !== "path") {
      for (let x = 0; x <= 200; x += 0.5) for (let y = 0; y <= 150; y += 0.5) if (inside([x, y], s.points)) yield { type: s.type, p: [x, y] as Point };
      continue;
    }
    for (let i = 1; i < s.points.length; i++) {
      const [[ax, ay], [bx, by]] = [s.points[i - 1], s.points[i]];
      const len = Math.hypot(bx - ax, by - ay);
      for (let d = 0; d <= len; d += 0.5) for (const side of [-1, 0, 1]) {
        const off = (side * PATH_WIDTH) / 2;
        yield { type: s.type, p: [ax + ((bx - ax) * d - (by - ay) * off) / len, ay + ((by - ay) * d + (bx - ax) * off) / len] as Point };
      }
    }
  }
}

test("the sample plan stays off planted land and the house", () => {
  let n = 0;
  for (const { type, p } of footprint()) {
    n++;
    assert.ok(![...PLANTED, HOUSE].some((area) => inside(p, area)), `${type} at ${p}`);
    // The path follows the existing dirt track and the entrance meets the road.
    if (type !== "path" && type !== "entrance") assert.ok(inside(p, EMPTY), `${type} off empty ground at ${p}`);
  }
  assert.ok(n > 1000);
});
