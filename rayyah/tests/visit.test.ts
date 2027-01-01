import assert from "node:assert/strict";
import { test } from "node:test";
import { KNOWN_CROPS } from "../lib/crops";
import { cropsIn, HARVEST, harvestMonths, monthsText } from "../lib/seasons";
import { EXPERIENCES, search, SHOWN, understand } from "../lib/visit";

const ids = (q: string) => search(understand(q)).map((m) => m.item.id);

test("reads the ready-made examples", () => {
  assert.deepEqual(understand("تجربة ريفية تناسب الكرسي المتحرك").needs, ["wheelchair"]);
  assert.deepEqual(understand("نزهة مع عربة طفل").needs, ["stroller", "kids"]);
  assert.ok(understand("جلسة عائلية هادئة").needs.includes("seating"));
});

test("reads spelling variants, prefixes, months, seasons and negation", () => {
  assert.deepEqual(understand("أبغى ورد في أبريل"), { needs: ["rose"], months: [4], elsewhere: false });
  assert.deepEqual(understand("نقطف الفراولة بالصيف").months, [6, 7, 8]);
  assert.deepEqual(understand("مكان بدون أطفال").needs, []);
  assert.deepEqual(understand("مزرعة بعيدة عن الزحام والضوضاء"), { needs: [], months: [], elsewhere: false });
});

test("only rural experiences are listed, and a hotel or cafe is said to be out of scope", () => {
  for (const q of ["فندق في الهدا", "أفضل المطاعم", "كوفي حلو"]) assert.ok(understand(q).elsewhere, q);
  assert.doesNotMatch(EXPERIENCES.map((e) => e.title).join(" "), /فندق|مقه|مطعم|متجر/);
});

test("no source mentions wheelchair or stroller access, so it stays unknown", () => {
  const found = search(understand("كرسي متحرك"));
  assert.equal(found.length, SHOWN);
  for (const m of found) assert.deepEqual([m.missing, m.reasons], [["wheelchair"], []]);
});

test("results that do not fit are left out once something fits", () => {
  assert.deepEqual(ids("أريد المبيت في مزرعة"), ["farm-stay"]);
  assert.equal(ids("قطف الثمار مع الأطفال")[0], "strawberry-picking");
  assert.equal(ids("ورد وجلسات في مارس")[0], "rose-distilling");
  assert.ok(EXPERIENCES.every((e) => e.sources.length && e.unknown.length));
});

test("the owner's months replace the published ones, and unknown stays empty", () => {
  assert.ok(Object.keys(HARVEST).every((c) => KNOWN_CROPS.includes(c)));
  assert.deepEqual(harvestMonths("طماطم", {}), []);
  assert.deepEqual(harvestMonths("رمان", { رمان: [9, 10] }), [9, 10]);
  assert.deepEqual(cropsIn("autumn", ["رمان", "ورد طائفي"], { رمان: [9, 10] }), ["رمان"]);
  assert.deepEqual(cropsIn("summer", ["رمان", "ورد طائفي"], {}), ["رمان"]);
  assert.equal(monthsText([4, 5, 6]), "من أبريل إلى يونيو");
  assert.equal(monthsText([3, 4]), "مارس وأبريل");
});
