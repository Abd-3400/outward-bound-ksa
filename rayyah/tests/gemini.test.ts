import assert from "node:assert/strict";
import { test } from "node:test";
import { z } from "zod";
import { aiAnalysis, aiContent, aiPlan, aiSeasonPlans } from "../lib/schema";
import { geminiSchema } from "../lib/server/gemini";

test("Gemini schemas keep their shape but drop the bounds it rejects", () => {
  for (const s of [aiAnalysis(24, 18), aiPlan, aiContent, aiSeasonPlans] as z.ZodType[]) {
    const text = JSON.stringify(geminiSchema(s));
    assert.doesNotMatch(text, /"(minItems|maxItems|minimum|maximum|\$schema)"/);
    assert.match(text, /"required"/);
  }
  assert.match(JSON.stringify(geminiSchema(aiAnalysis(24, 18))), /"enum":\["P"/);
});

test("a row with a missing cell is still refused", () => {
  const rows = (n: number) => Array.from({ length: 4 }, (_, y) => ({ y, cells: Array(n).fill("P") }));
  const reply = (n: number) => ({ suitable: true, issue: "", observations: [], roadSide: "bottom", rows: rows(n) });
  assert.ok(aiAnalysis(5, 4).safeParse(reply(5)).success);
  assert.ok(!aiAnalysis(5, 4).safeParse(reply(4)).success);
});
