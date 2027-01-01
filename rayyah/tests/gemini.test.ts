import assert from "node:assert/strict";
import { test } from "node:test";
import { z } from "zod";
import { aiAnalysis, aiContent, aiPlan, aiSeasonPlans } from "../lib/schema";
import { askGemini, geminiSchema } from "../lib/server/gemini";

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

test("any time limit works, including one that does not halve evenly", async (t) => {
  process.env.GEMINI_API_KEY = "test";
  t.mock.method(Date, "now", () => 1_000);
  t.mock.method(globalThis, "fetch", async () => Response.json({ status: "completed", steps: [{ type: "model_output", content: [{ type: "text", text: "{}" }] }] }));
  for (const timeoutMs of [60_000, 60_001]) {
    assert.equal(await askGemini({ schema: z.object({}), name: "x", instructions: "", text: "", effort: "low", timeoutMs }), "{}");
  }
});
