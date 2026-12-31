/** أوامر تعديل الخطة: يقترحها النموذج أو المحلل البسيط، والكود وحده ينفذها ويتحقق منها. */
import { INTERESTS, PLACES, TRANSPORT, getPlace, sanitizePrefs } from "./data";
import { countStops, formatTime, normalizeAr, riyal } from "./format";
import { alternatives, buildSchedule, handleClosed, optimizeOrder, planByRules, scorePlace, travel, withStops } from "./planner";
import type { Interest, Place, Prefs, Trip } from "./types";

export type Op =
  | { type: "remove"; placeId: string }
  | { type: "replace"; placeId: string; newPlaceId: string | null }
  | { type: "add"; placeId: string | null }
  | { type: "closed"; placeId: string }
  | { type: "move"; placeId: string; position: number }
  | { type: "set"; patch: Partial<Prefs> }
  | { type: "replan" };

export interface ChatResult { trip: Trip; message: string; changed: boolean }
const name = (id: string) => getPlace(id)?.name ?? "المكان";

const describe = (trip: Trip) => {
  const s = buildSchedule(trip.stopIds, trip.prefs, trip.closedIds);
  if (!s.stops.length) return "الخطة فارغة الآن.";
  return s.issues.length
    ? `انتبه: ${s.issues[0].message}`
    : `الخطة الآن ${countStops(s.stops.length)}، وتنتهي ${formatTime(s.endMin)} بتكلفة ${riyal(s.totalCost)}.`;
};

export function applyOps(trip: Trip, ops: Op[]): ChatResult {
  let t = trip, changed = false;
  const log: string[] = [];
  const settle = (ids: string[]) => {
    // نحافظ على ترتيب المستخدم ما دام صالحًا، ولا نعيد الترتيب إلا لإصلاح مخالفة.
    if (!buildSchedule(ids, t.prefs, t.closedIds).issues.length) return ids;
    return optimizeOrder(ids, t.prefs, t.closedIds) ?? ids;
  };
  for (const op of ops.slice(0, 6)) {
    if (op.type === "remove") {
      if (!t.stopIds.includes(op.placeId)) { log.push(`${name(op.placeId)} ليس في خطتك.`); continue; }
      t = withStops(t, t.stopIds.filter((id) => id !== op.placeId)); changed = true; log.push(`حذفت ${name(op.placeId)}.`);
    } else if (op.type === "closed") {
      if (!t.stopIds.includes(op.placeId)) { log.push(`${name(op.placeId)} ليس في خطتك.`); continue; }
      const r = handleClosed(t, op.placeId); t = r.trip; changed = true; log.push(r.message);
    } else if (op.type === "replace") {
      const alts = alternatives(t, op.placeId);
      const alt = op.newPlaceId ? alts.find((a) => a.place.id === op.newPlaceId) : alts[0];
      if (!alt) {
        log.push(op.newPlaceId ? `لم أستبدل ${name(op.placeId)}: ${name(op.newPlaceId)} لا يناسب وقتك أو ميزانيتك أو ساعات عمله.` : `لا يوجد بديل لـ${name(op.placeId)} ضمن وقتك وميزانيتك.`);
        continue;
      }
      t = withStops(t, alt.stopIds); changed = true; log.push(`استبدلت ${name(op.placeId)} بـ${alt.place.name}.`);
    } else if (op.type === "add") {
      const options = (op.placeId ? [getPlace(op.placeId)] : [...PLACES].sort((a, b) => scorePlace(b, t.prefs) - scorePlace(a, t.prefs)))
        .filter((p): p is Place => !!p && !t.stopIds.includes(p.id) && !t.closedIds.includes(p.id));
      if (t.stopIds.length >= 5) { log.push("الحد الأعلى خمس محطات؛ احذف محطة أولًا."); continue; }
      const base = buildSchedule(t.stopIds, t.prefs, t.closedIds).issues.length;
      let done = false;
      for (const p of options) {
        const order = base ? null : optimizeOrder([...t.stopIds, p.id], t.prefs, t.closedIds);
        if (!order) continue;
        t = withStops(t, order); changed = done = true; log.push(`أضفت ${p.name}.`); break;
      }
      if (!done) log.push(op.placeId && t.stopIds.includes(op.placeId) ? `${name(op.placeId)} موجود في خطتك.` : op.placeId ? `لم أضف ${name(op.placeId)}: لا يتسع له وقتك أو ميزانيتك أو ساعات عمله.` : "لا توجد محطة إضافية تناسب وقتك وميزانيتك.");
    } else if (op.type === "move") {
      if (!t.stopIds.includes(op.placeId)) continue;
      const ids = t.stopIds.filter((id) => id !== op.placeId);
      ids.splice(Math.min(ids.length, Math.max(0, op.position - 1)), 0, op.placeId);
      t = withStops(t, ids); changed = true; log.push(`نقلت ${name(op.placeId)}.`);
    } else if (op.type === "set") {
      const prefs = sanitizePrefs({ ...t.prefs, ...op.patch });
      t = { ...t, prefs };
      const ids = settle(t.stopIds);
      if (op.patch.interests || op.patch.stops || !ids.length || buildSchedule(ids, prefs, t.closedIds).issues.length) t = { ...planByRules(prefs, t.closedIds), unmet: t.unmet };
      else t = withStops(t, ids);
      changed = true; log.push("حدّثت شروط رحلتك وراجعت المحطات.");
      if (t.shortfall) log.push(t.shortfall.message);
    } else if (op.type === "replan") {
      t = { ...planByRules(t.prefs, t.closedIds), unmet: t.unmet }; changed = true; log.push("أعدت بناء الخطة.");
    }
  }
  return { trip: t, changed, message: [...log, changed ? describe(t) : ""].filter(Boolean).join(" ") };
}

const NUM_WORDS: [RegExp, number][] = [[/الاولي?|اول محطه/, 0], [/الثانيه?/, 1], [/الثالثه?/, 2], [/الرابعه?/, 3], [/الخامسه?/, 4], [/الاخيره?|اخر محطه/, -1]];
const INTEREST_WORDS: Record<Interest, string[]> = {
  roses: ["ورد"], nature: ["طبيعه", "جبل", "جبال"], heritage: ["تراث", "تاريخ", "اثار"], museum: ["متحف", "متاحف"],
  family: ["عائلي", "اطفال", "العاب"], adventure: ["مغامره", "مغامرات"], shopping: ["تسوق"], photo: ["تصوير"],
};
const SHORT_NAMES: Record<string, string[]> = {
  "shubra-palace": ["شبرا"], "ibn-abbas-mosque": ["ابن عباس", "بن عباس"], "souq-okaz": ["عكاظ"], "hada-cable-car": ["تلفريك"],
  "kar-village": ["الكر"], "hada-viewpoint": ["مطل"], "shafa-daka": ["الشفا", "دكا"], "rose-factory": ["معمل", "تقطير"], "rose-farm": ["مزارع", "مزرعه"],
  "rudaf-park": ["الردف"], "balad-market": ["سوق البلد", "البلد"], "saiysad-park": ["سيسد"], "sharif-museum": ["متحف الشريف", "الشريف"],
  "samallagi-dam": ["السملقي"], "okrama-dam": ["عكرمه"],
};
/** يحلل الطلبات الشائعة بالقواعد عند غياب الذكاء الاصطناعي. */
export function parseByRules(text: string, trip: Trip): Op[] {
  const q = normalizeAr(text);
  const mentioned = PLACES.filter((p) => q.includes(normalizeAr(p.name)) || SHORT_NAMES[p.id]?.some((n) => q.includes(normalizeAr(n)))).map((p) => p.id)
    .sort((a, b) => firstIndex(q, a) - firstIndex(q, b));
  const nth = NUM_WORDS.find(([re]) => re.test(q));
  const target = mentioned.find((id) => trip.stopIds.includes(id)) ?? (nth ? trip.stopIds.at(nth[1]) : undefined);
  const other = mentioned.find((id) => id !== target && !trip.stopIds.includes(id));
  const num = q.match(/\d+/)?.[0];
  if (/مغلق|مقفل|مسكر/.test(q) && target) return [{ type: "closed", placeId: target }];
  if (/ميزاني|ريال/.test(q) && num) return [{ type: "set", patch: { budget: Number(num) } }];
  if (/استبدل|بدل|غير/.test(q) && target) return [{ type: "replace", placeId: target, newPlaceId: other ?? null }];
  if (/احذف|حذف|شيل|الغ|ازل/.test(q) && target) return [{ type: "remove", placeId: target }];
  if (/ارخص|اوفر|اقل تكلف|وفر/.test(q)) {
    const s = buildSchedule(trip.stopIds, trip.prefs), dear = [...s.stops].sort((a, b) => b.entryCost + b.travelCost - a.entryCost - a.travelCost)[0];
    const cheaper = dear && alternatives(trip, dear.placeId).filter((a) => a.schedule.totalCost < s.totalCost).sort((a, b) => a.schedule.totalCost - b.schedule.totalCost)[0];
    return cheaper ? [{ type: "replace", placeId: dear.placeId, newPlaceId: cheaper.place.id }] : [];
  }
  if (/يوم كامل/.test(q)) return [{ type: "set", patch: { durationMin: 600 } }];
  if (/نصف يوم/.test(q)) return [{ type: "set", patch: { durationMin: 300 } }];
  if (/ساعتين/.test(q)) return [{ type: "set", patch: { durationMin: 120, stops: 2 } }];
  if (/اقصر|اسرع|متعب|تعبت|اختصر/.test(q) && trip.stopIds.length > 1) {
    const s = buildSchedule(trip.stopIds, trip.prefs);
    const long = [...s.stops].sort((a, b) => b.travelMin + b.end - b.start - (a.travelMin + a.end - a.start))[0];
    return [{ type: "remove", placeId: long.placeId }];
  }
  if (/اضف|ضيف|زد|زود|ابغي|اريد|ودي|نبي/.test(q)) {
    if (other) return [{ type: "add", placeId: other }];
    const want = (Object.keys(INTERESTS) as Interest[]).filter((i) => INTEREST_WORDS[i].some((w) => q.includes(w)));
    if (want.length) {
      const pick = [...PLACES].filter((p) => !trip.stopIds.includes(p.id) && !trip.closedIds.includes(p.id) && p.interests.some((i) => want.includes(i)))
        .sort((a, b) => scorePlace(b, { ...trip.prefs, interests: want }) - scorePlace(a, { ...trip.prefs, interests: want }));
      const fits = pick.find((p) => optimizeOrder([...trip.stopIds, p.id], trip.prefs, trip.closedIds)) ?? pick[0];
      return fits ? [{ type: "add", placeId: fits.id }] : [];
    }
    if (/محطه|مكان/.test(q)) return [{ type: "add", placeId: null }];
  }
  if (/من جديد|اعد|خطه جديده/.test(q)) return [{ type: "replan" }];
  return [];
}
const firstIndex = (q: string, id: string) => Math.min(...[getPlace(id)!.name, ...(SHORT_NAMES[id] ?? [])].map((n) => q.indexOf(normalizeAr(n))).filter((i) => i >= 0));
export const RULES_HELP = "المساعد الذكي غير متصل الآن، لكني أفهم طلبات مثل: «احذف المحطة الثانية»، «استبدل التلفريك»، «خطة أرخص»، «أضف مكانًا للتسوق»، «الميزانية 200 ريال»، «قصر شبرا مغلق».";

/** سياق مختصر للنموذج عن المسافات من وسط المدينة. */
export const minutesFromCentre = (p: Place, mode: Prefs["transport"]) => travel(TRANSPORT.origin, p.coords, mode).min;
