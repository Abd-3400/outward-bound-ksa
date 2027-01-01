import assert from "node:assert/strict";
import { test } from "node:test";
import { giveBack, PER_DAY, PER_VISITOR, release, reserve, take, type Usage } from "../lib/server/quota";

const use = (u: Usage | null, id: string, day = "2027-01-01") => {
  const r = take(u, id, day);
  assert.ok(typeof r !== "string", String(r));
  return r.usage;
};

test("a visitor gets two pictures, on any day", () => {
  const u = use(use(null, "a"), "a");
  assert.equal(take(u, "a", "2027-01-01"), "visitor_limit");
  assert.equal(take(u, "a", "2027-02-01"), "visitor_limit");
  assert.equal(use(u, "b").site, 3);
});

test("the site stops at twenty a day and starts again the next", () => {
  let u: Usage | null = null;
  for (let i = 0; i < PER_DAY; i++) u = use(u, `v${i}`);
  assert.equal(take(u, "new", "2027-01-01"), "day_limit");
  assert.equal(use(u, "new", "2027-01-02").site, 1);
});

test("a picture that was never made is given back", () => {
  const u = giveBack(use(use(null, "a"), "a"), "a", "2027-01-01");
  assert.deepEqual([u.site, u.visitors.a[0]], [1, 1]);
});

test("reserve and release work end to end", async () => {
  for (let i = PER_VISITOR - 1; i >= 0; i--) assert.equal(await reserve("x"), i);
  assert.equal(await reserve("x"), "visitor_limit");
  await release("x");
  assert.equal(await reserve("x"), 0);
});
