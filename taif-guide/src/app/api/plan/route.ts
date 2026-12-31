import { sanitizeIds, sanitizePrefs } from "@/lib/data";
import { planByRules, planFromAI } from "@/lib/planner";
import { RULES, placesFor, prefsFor } from "@/lib/server/context";
import { readBody } from "@/lib/server/guard";
import { sanitizeUnmet } from "@/lib/unmet";
import { askJson } from "@/lib/server/openai";

export const maxDuration = 30;

export async function POST(req: Request) {
  const r = await readBody(req, 20_000);
  if ("error" in r) return r.error;
  const prefs = sanitizePrefs(r.body.prefs), closedIds = sanitizeIds(r.body.closedIds);
  const places = placesFor(prefs, closedIds);
  const ai = await askJson<{ stops: { id: string; reason: string }[]; unmet: string[] }>({
    name: "taif_plan",
    system: `أنت مخطط رحلات في الطائف. اختر محطات تناسب الزائر ورتّبها لتقليل التنقل واحترام ساعات العمل والميزانية الإجمالية والمدة (تشمل التنقل). اكتب لكل محطة سببًا من جملة واحدة يربطها برغبة الزائر.\nفي unmet انسخ حرفيًا من wish أسماء الأماكن أو الخدمات أو الأنشطة التي طلبها الزائر ولا يوفرها أي مكان في القائمة (كلمة إلى ثلاث كلمات لكل طلب). لا تضع فيها أوصافًا عامة مثل الهدوء أو الغروب، ولا ما رفضه الزائر. إن لم يوجد فأعد قائمة فارغة.\n${RULES}`,
    user: JSON.stringify({ visitor: prefsFor(prefs), places }),
    schema: {
      type: "object", additionalProperties: false, required: ["stops", "unmet"],
      properties: { unmet: { type: "array", items: { type: "string" } }, stops: { type: "array", items: { type: "object", additionalProperties: false, required: ["id", "reason"], properties: { id: { type: "string", enum: places.map((p) => p.id) }, reason: { type: "string" } } } } },
    },
  });
  const picks = Array.isArray(ai?.stops) ? ai.stops.filter((s) => typeof s?.id === "string" && typeof s?.reason === "string") : null;
  return Response.json({ trip: picks ? planFromAI(prefs, closedIds, picks, sanitizeUnmet(ai?.unmet)) : planByRules(prefs, closedIds) });
}
