import { INTERESTS, PLACES, TRANSPORT, sanitizeIds, sanitizePrefs } from "@/lib/data";
import { RULES_HELP, applyOps, parseByRules, type Op } from "@/lib/chat";
import { isSafeText } from "@/lib/planner";
import { RULES, placesFor, prefsFor } from "@/lib/server/context";
import { readBody } from "@/lib/server/guard";
import { findUnmet, sanitizeUnmet, unmetMessage } from "@/lib/unmet";
import { askJson } from "@/lib/server/openai";
import type { Prefs, Trip } from "@/lib/types";

export const maxDuration = 30;

type AiOp = { type: Op["type"]; placeId: string | null; newPlaceId: string | null; position: number | null; budget: number | null; durationMin: number | null; stops: number | null; start: string | null; transport: string | null; interests: string[] | null };
const ids = PLACES.map((p) => p.id);
const nul = (s: Record<string, unknown>) => ({ anyOf: [s, { type: "null" }] });
const opProps = {
  type: { type: "string", enum: ["remove", "replace", "add", "closed", "move", "set", "replan"] },
  placeId: nul({ type: "string", enum: ids }), newPlaceId: nul({ type: "string", enum: ids }), position: nul({ type: "integer" }),
  budget: nul({ type: "integer" }), durationMin: nul({ type: "integer" }), stops: nul({ type: "integer" }), start: nul({ type: "string" }),
  transport: nul({ type: "string", enum: Object.keys(TRANSPORT.modes) }), interests: nul({ type: "array", items: { type: "string", enum: Object.keys(INTERESTS) } }),
};
function toOp(o: AiOp): Op | null {
  const known = (x: string | null) => (x && ids.includes(x) ? x : null);
  const placeId = known(o.placeId);
  switch (o.type) {
    case "remove": case "closed": return placeId ? { type: o.type, placeId } : null;
    case "replace": return placeId ? { type: "replace", placeId, newPlaceId: known(o.newPlaceId) } : null;
    case "add": return { type: "add", placeId };
    case "move": return placeId && typeof o.position === "number" ? { type: "move", placeId, position: o.position } : null;
    case "replan": return { type: "replan" };
    case "set": {
      const patch = Object.fromEntries((["budget", "durationMin", "stops", "start", "transport", "interests"] as const).filter((k) => o[k] !== null && o[k] !== undefined).map((k) => [k, o[k]]));
      return Object.keys(patch).length ? { type: "set", patch: patch as Partial<Prefs> } : null;
    }
    default: return null;
  }
}

export async function POST(req: Request) {
  const r = await readBody(req, 30_000);
  if ("error" in r) return r.error;
  const message = typeof r.body.message === "string" ? r.body.message.trim().slice(0, 500) : "";
  if (!message) return Response.json({ error: "اكتب طلبك أولًا." }, { status: 400 });
  const raw = (r.body.trip ?? {}) as Partial<Trip>;
  const reasons = raw.reasons && typeof raw.reasons === "object" ? Object.fromEntries(Object.entries(raw.reasons).filter((e): e is [string, string] => ids.includes(e[0]) && typeof e[1] === "string").map(([k, v]) => [k, v.slice(0, 300)])) : {};
  const trip: Trip = { prefs: sanitizePrefs(raw.prefs), stopIds: sanitizeIds(raw.stopIds).slice(0, 5), closedIds: sanitizeIds(raw.closedIds), reasons, source: "manual", shortfall: null, unmet: sanitizeUnmet(raw.unmet) };

  const ai = await askJson<{ reply: string; ops: AiOp[] }>({
    name: "taif_edit",
    system: `أنت مساعد يعدّل برنامج رحلة في الطائف. حوّل طلب الزائر إلى أقل عدد من الأوامر (ops)، واكتب ردًا قصيرًا (reply) يصف ما ستحاول فعله دون الجزم بنجاحه، فالتطبيق يتحقق ثم يعرض النتيجة.
الأوامر: remove حذف، replace استبدال (newPlaceId اختياري)، add إضافة، closed المكان مغلق، move نقل إلى position يبدأ من واحد، set تغيير الشروط (start بصيغة HH:MM)، replan إعادة بناء كاملة. ضع null في الحقول غير المستخدمة.
إذا كان الطلب سؤالًا أو خارج موضوع الرحلة فأعد ops فارغة ورد مناسب. لا تجب عن أسئلة التاريخ؛ وجّه الزائر إلى صفحة قصة المكان.\n${RULES}`,
    user: JSON.stringify({ request: message, currentStops: trip.stopIds, visitor: prefsFor(trip.prefs), places: placesFor(trip.prefs, trip.closedIds) }),
    schema: { type: "object", additionalProperties: false, required: ["reply", "ops"], properties: { reply: { type: "string" }, ops: { type: "array", items: { type: "object", additionalProperties: false, required: Object.keys(opProps), properties: opProps } } } },
  });
  if (ai && Array.isArray(ai.ops)) {
    const ops = ai.ops.map(toOp).filter((o): o is Op => !!o);
    let result = applyOps(trip, ops);
    // اقتراح النموذج قد لا يناسب الوقت أو الميزانية؛ نجرّب عندها بحث الكود عن تعديل صالح للطلب نفسه.
    if (ops.length && !result.changed) {
      const retry = applyOps(trip, parseByRules(message, trip));
      if (retry.changed) result = retry;
    }
    // نتيجة الكود مقدمة على كلام النموذج؛ ولا يُعرض رد النموذج إلا إذا لم ينفذ شيء وخلا من الأرقام.
    const reply = result.message || (typeof ai.reply === "string" && isSafeText(ai.reply) ? ai.reply.trim() : "لم أفهم التعديل المطلوب. جرّب: «احذف المحطة الثانية».");
    return Response.json({ trip: result.trip, changed: result.changed, reply, source: "ai" });
  }
  const ops = parseByRules(message, trip);
  const result = applyOps(trip, ops), missing = ops.length ? [] : findUnmet(message);
  return Response.json({ trip: result.trip, changed: result.changed, reply: result.message || (missing.length ? unmetMessage(missing) : RULES_HELP), source: "rules" });
}
