import assert from "node:assert/strict";
import { test } from "node:test";
import { PLACES, search, understand } from "../lib/visit";

test("reads the ready-made examples", () => {
  assert.deepEqual(understand("مكان يناسب الكرسي المتحرك").needs, ["wheelchair"]);
  assert.deepEqual(understand("نزهة مع عربة طفل").needs, ["stroller", "kids"]);
  assert.ok(understand("جلسة عائلية هادئة").needs.includes("seating"));
});

test("reads spelling variants, prefixes, months and seasons", () => {
  assert.deepEqual(understand("أبغى قهوة وورد في أبريل"), { needs: ["rose", "drinks"], months: [4] });
  assert.deepEqual(understand("نقطف الفراولة بالصيف"), { needs: ["picking"], months: [6, 7, 8] });
  assert.deepEqual(understand("مكان بدون أطفال").needs, []);
  assert.deepEqual(understand("سؤال عشوائي"), { needs: [], months: [] });
});

test("ordinary words do not trigger a need", () => {
  assert.deepEqual(understand("مزرعة بعيدة عن الزحام والضوضاء"), { needs: [], months: [] });
});

test("no source mentions wheelchair or stroller access, so it stays unknown", () => {
  for (const m of search(understand("كرسي متحرك وعربة"))) {
    assert.deepEqual(m.missing.filter((n) => n !== "kids"), ["wheelchair", "stroller"]);
    assert.deepEqual(m.reasons, []);
  }
});

test("the best supported place comes first and every place has a source", () => {
  assert.equal(search(understand("جلسة عائلية مع أطفال نقطف الثمار"))[0].place.id, "strawberry");
  assert.equal(search(understand("ورد وجلسات في مارس"))[0].place.id, "bin-salman");
  assert.ok(PLACES.every((p) => p.sources.length > 0 && p.unknown.length > 0));
});
