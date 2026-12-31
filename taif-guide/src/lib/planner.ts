/**
 * محرك التخطيط: كل الأوقات والتكاليف تُحسب هنا من ملفات JSON، ولا يُقبل أي رقم من الذكاء الاصطناعي.
 * يعمل على الخادم وفي المتصفح (وهو نفسه المخطط البديل عند تعذر الاتصال).
 */
import { findUnmet } from "./unmet";
import { INTERESTS, PLACES, TRANSPORT, getPlace } from "./data";
import { countStops, formatDuration, formatHours, formatTime, normalizeAr, parseTime, riyal } from "./format";
import type { Issue, Place, Prefs, Schedule, Stop, Suggestion, Trip } from "./types";

type LatLng = { lat: number; lng: number };
export const MAX_WAIT = 45;

export function haversineKm(a: LatLng, b: LatLng) {
  const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLng = (b.lng - a.lng) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLng / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
export function travel(a: LatLng, b: LatLng, mode: Prefs["transport"]) {
  const m = TRANSPORT.modes[mode];
  const km = haversineKm(a, b) * TRANSPORT.roadFactor;
  return {
    km: Math.round(km * 10) / 10,
    min: Math.ceil(((km / m.kmh) * 60 + m.overheadMinutes) / 5) * 5,
    cost: Math.round(m.baseCost + km * m.costPerKm),
    tooFar: m.maxLegKm !== null && km > m.maxLegKm,
  };
}
/** أقرب وقت يمكن أن تبدأ فيه الزيارة وتنتهي قبل الإغلاق، أو null. */
export function visitWindow(p: Place, arrive: number): { start: number; wait: number } | null {
  const open = parseTime(p.hours.open);
  let close = parseTime(p.hours.close);
  if (open === close) return { start: arrive, wait: 0 };
  if (close <= open) close += 1440;
  for (const day of [-1440, 0, 1440]) {
    const start = Math.max(arrive, open + day);
    if (start + p.visitMinutes <= close + day && start - arrive <= MAX_WAIT) return { start, wait: start - arrive };
  }
  return null;
}
const resolve = (ids: string[]) => ids.map(getPlace).filter((p): p is Place => !!p);

/** يبني الجدول بالترتيب المعطى ويسجل كل مخالفة للميزانية أو الوقت أو ساعات العمل دون إخفائها. */
export function buildSchedule(ids: string[], prefs: Prefs, closedIds: string[] = []): Schedule {
  const startMin = parseTime(prefs.start);
  const stops: Stop[] = [], issues: Issue[] = [];
  let t = startMin, pos: LatLng = TRANSPORT.origin;
  for (const p of resolve(ids)) {
    const leg = travel(pos, p.coords, prefs.transport);
    if (leg.tooFar) issues.push({ kind: "walk", placeId: p.id, message: `المشي إلى ${p.name} طويل (نحو ${leg.km} كم).` });
    const arrive = t + leg.min;
    const w = visitWindow(p, arrive);
    if (closedIds.includes(p.id)) issues.push({ kind: "closed", placeId: p.id, message: `أبلغت أن ${p.name} مغلق.` });
    else if (!w) issues.push({ kind: "closed", placeId: p.id, message: `${p.name}: تصل ${formatTime(arrive)}، ولا يتسع وقت العمل للزيارة (${formatHours(p.hours)}).` });
    const start = w?.start ?? arrive;
    stops.push({
      placeId: p.id, travelMin: leg.min, travelKm: leg.km, travelCost: leg.cost,
      waitMin: w?.wait ?? 0, start, end: start + p.visitMinutes, entryCost: p.costPerPerson * prefs.people,
    });
    t = start + p.visitMinutes; pos = p.coords;
  }
  const entryCost = stops.reduce((s, x) => s + x.entryCost, 0);
  const travelCost = stops.reduce((s, x) => s + x.travelCost, 0);
  const totalCost = entryCost + travelCost, totalMin = t - startMin;
  if (totalCost > prefs.budget) issues.push({ kind: "budget", message: `التكلفة ${riyal(totalCost)} تتجاوز ميزانيتك (${riyal(prefs.budget)}) بمقدار ${riyal(totalCost - prefs.budget)}.` });
  if (totalMin > prefs.durationMin) issues.push({ kind: "time", message: `البرنامج يحتاج ${formatDuration(totalMin, true)}، ووقتك ${formatDuration(prefs.durationMin)}.` });
  return { stops, startMin, endMin: t, totalMin, entryCost, travelCost, totalCost, issues };
}

const hasWord = (note: string, words: string[]) => words.some((w) => note.includes(normalizeAr(w)));
export function scorePlace(p: Place, prefs: Prefs) {
  const note = normalizeAr(prefs.note);
  let s = 1 + p.interests.filter((i) => prefs.interests.includes(i)).length * 10;
  if (p.goodFor.includes(prefs.companion)) s += 3; else s -= 8;
  if (note) {
    if (hasWord(note, [p.name])) s += 25;
    s += Math.min(16, p.keywords.filter((k) => hasWord(note, [k])).length * 8);
  }
  return s;
}

type Best = { ids: string[]; cost: number; min: number; score: number };
/**
 * برمجة ديناميكية على (المجموعة، آخر محطة): تحتفظ بأبكر وصول لكل حالة،
 * ثم تختار أعلى المجموعات ملاءمة ضمن القيود. تعيد أفضل نتيجة لكل عدد محطات.
 */
function search(pool: Place[], prefs: Prefs, maxStops: number, objective: "score" | "cost" | "time" = "score") {
  type Node = { t: number; cost: number; last: number; mask: number; prev: Node | null };
  const start = parseTime(prefs.start), n = pool.length;
  const base = pool.map((p) => scorePlace(p, prefs));
  const leg = pool.map((a) => pool.map((b) => travel(a.coords, b.coords, prefs.transport)));
  const first = pool.map((b) => travel(TRANSPORT.origin, b.coords, prefs.transport));
  const entry = pool.map((p) => p.costPerPerson * prefs.people);
  const best: (Best | undefined)[] = [];
  let layer = new Map<number, Node>();
  const step = (from: Node | null, i: number, next: Map<number, Node>) => {
    const l = from ? leg[from.last][i] : first[i];
    if (l.tooFar) return;
    const w = visitWindow(pool[i], (from?.t ?? start) + l.min);
    if (!w) return;
    const t = w.start + pool[i].visitMinutes, cost = (from?.cost ?? 0) + l.cost + entry[i];
    if (cost > prefs.budget || t - start > prefs.durationMin) return;
    const mask = (from?.mask ?? 0) | (1 << i), key = mask * 32 + i, old = next.get(key);
    const better = !old || (objective === "cost" ? cost < old.cost || (cost === old.cost && t < old.t) : t < old.t || (t === old.t && cost < old.cost));
    if (better) next.set(key, { t, cost, last: i, mask, prev: from });
  };
  for (let size = 1; size <= maxStops; size++) {
    const next = new Map<number, Node>();
    if (size === 1) for (let i = 0; i < n; i++) step(null, i, next);
    else for (const node of layer.values()) for (let i = 0; i < n; i++) if (!(node.mask & (1 << i))) step(node, i, next);
    let top: Node | null = null, topVal = -Infinity;
    for (const node of next.values()) {
      let val: number;
      if (objective === "cost") val = -node.cost - node.t / 1e5;
      else if (objective === "time") val = -node.t - node.cost / 1e5;
      else {
        val = 0; const cats = new Set<string>();
        for (let i = 0; i < n; i++) if (node.mask & (1 << i)) {
          val += base[i]; if (cats.has(pool[i].category)) val -= 5; cats.add(pool[i].category);
        }
        val -= (node.t - start) * 0.03 + node.cost * 0.005;
      }
      if (val > topVal) { topVal = val; top = node; }
    }
    if (top) {
      const ids: string[] = [];
      for (let x: Node | null = top; x; x = x.prev) ids.unshift(pool[x.last].id);
      best[size] = { ids, cost: top.cost, min: top.t - start, score: topVal };
    }
    layer = next;
    if (!next.size) break;
  }
  return best;
}
const available = (closedIds: string[]) => PLACES.filter((p) => !closedIds.includes(p.id));

/** يعيد أفضل ترتيب صالح لمجموعة محددة من المحطات، أو null إن لم يوجد ترتيب يحترم القيود. */
export function optimizeOrder(ids: string[], prefs: Prefs, closedIds: string[] = []): string[] | null {
  const pool = resolve(ids).filter((p) => !closedIds.includes(p.id));
  if (pool.length !== ids.length || !pool.length) return null;
  return search(pool, prefs, pool.length)[pool.length]?.ids ?? null;
}

/** يشرح لماذا لم يكتمل العدد المطلوب ويقترح تعديلات تم التحقق من أنها تكفي فعلًا. */
export function explainShortfall(prefs: Prefs, closedIds: string[], found: number): Trip["shortfall"] {
  const pool = available(closedIds), want = prefs.stops;
  const minCost = search(pool, { ...prefs, budget: Infinity }, want, "cost")[want];
  const minTime = search(pool, { ...prefs, durationMin: 900 }, want, "time")[want];
  const suggestions: Suggestion[] = [], why: string[] = [];
  const works = (patch: Partial<Prefs>) => !!search(pool, { ...prefs, ...patch }, want)[want];
  if (minCost && minCost.cost > prefs.budget) {
    const budget = Math.ceil(minCost.cost / 10) * 10;
    why.push(`أقل تكلفة ممكنة لـ${countStops(want, true)} ضمن وقتك نحو ${riyal(minCost.cost)}، وميزانيتك ${riyal(prefs.budget)}`);
    if (works({ budget })) suggestions.push({ label: `ارفع الميزانية إلى ${riyal(budget)}`, patch: { budget } });
  }
  if (minTime && minTime.min > prefs.durationMin) {
    const durationMin = Math.min(720, Math.ceil(minTime.min / 30) * 30);
    why.push(`أقصر برنامج من ${countStops(want, true)} يحتاج ${formatDuration(minTime.min, true)}، ووقتك ${formatDuration(prefs.durationMin)}`);
    if (works({ durationMin })) suggestions.push({ label: `مدّد الوقت إلى ${formatDuration(durationMin, true)}`, patch: { durationMin } });
  }
  if (prefs.transport === "walk" && works({ transport: "car" })) {
    why.push("المسافات بين أغلب الوجهات أطول من المشي المريح");
    suggestions.push({ label: "تنقّل بالسيارة", patch: { transport: "car" } });
  }
  const start = ["09:00", "10:00", "14:00", "16:00"].find((s) => s !== prefs.start && works({ start: s }));
  if (!suggestions.length && start) {
    why.push(`كثير من الأماكن مغلق أو يوشك على الإغلاق عند ${formatTime(parseTime(prefs.start))}`);
    suggestions.push({ label: `ابدأ ${formatTime(parseTime(start))}`, patch: { start } });
  }
  if (found >= 2) suggestions.push({ label: `اكتفِ ب${countStops(found, true)}`, patch: { stops: found } });
  if (!suggestions.length) {
    const patch: Partial<Prefs> = { start: "14:00", durationMin: Math.max(300, prefs.durationMin), budget: Math.max(200, prefs.budget), transport: "car" };
    if (works(patch)) suggestions.push({ label: "جرّب نصف يوم بالسيارة من 2:00 م", patch });
  }
  const head = found === 0 ? "لم نجد برنامجًا يناسب هذه الشروط" : `وجدنا ${countStops(found, true)} فقط من أصل ${want}`;
  return { message: `${head}. ${why.length ? why.join("، و") : "الوقت والميزانية وساعات العمل معًا لا تسمح بأكثر"}.`, suggestions };
}

export function reasonFor(p: Place, prefs: Prefs): string {
  const hit = p.interests.filter((i) => prefs.interests.includes(i)).map((i) => INTERESTS[i]);
  const parts: string[] = [];
  if (hit.length) parts.push(`يوافق اهتمامك: ${hit.join("، ")}`);
  const kw = prefs.note ? p.keywords.filter((k) => hasWord(normalizeAr(prefs.note), [k])) : [];
  if (kw.length) parts.push(`ويقترب من رغبتك (${kw.slice(0, 2).join("، ")})`);
  if (!parts.length) parts.push(p.costPerPerson === 0 ? "محطة مجانية تناسب مسارك" : "تناسب مسارك ووقتك");
  else if (p.costPerPerson === 0) parts.push("ودون رسوم دخول حسب بياناتنا التجريبية");
  return parts.join("، ") + ".";
}
const reasonsFor = (ids: string[], prefs: Prefs) => Object.fromEntries(resolve(ids).map((p) => [p.id, reasonFor(p, prefs)]));

/** المخطط بالقواعد. */
export function planByRules(prefs: Prefs, closedIds: string[] = []): Trip {
  const best = search(available(closedIds), prefs, prefs.stops);
  let n = prefs.stops;
  while (n > 0 && !best[n]) n--;
  const ids = best[n]?.ids ?? [];
  return {
    prefs, stopIds: ids, closedIds, reasons: reasonsFor(ids, prefs), source: "rules", unmet: findUnmet(prefs.note),
    shortfall: ids.length < prefs.stops ? explainShortfall(prefs, closedIds, ids.length) : null,
  };
}

/** يعيد بناء الرحلة من محطات مختارة (تعديل يدوي أو محادثة) مع الحفاظ على الأسباب السابقة. */
export function withStops(trip: Trip, stopIds: string[], extra: Partial<Trip> = {}): Trip {
  const next = { ...trip, source: "manual" as const, shortfall: null, aiNote: undefined, ...extra, stopIds };
  return { ...next, reasons: { ...reasonsFor(stopIds, next.prefs), ...Object.fromEntries(Object.entries(next.reasons).filter(([id]) => stopIds.includes(id))) } };
}

/** بدائل محطة: كل بديل يحترم الميزانية والوقت وساعات العمل، والأقرب تصنيفًا ومكانًا أولًا. */
export function alternatives(trip: Trip, placeId: string, closedIds = trip.closedIds): { place: Place; schedule: Schedule; stopIds: string[] }[] {
  const old = getPlace(placeId);
  if (!old || !trip.stopIds.includes(placeId)) return [];
  return available(closedIds)
    .filter((p) => !trip.stopIds.includes(p.id))
    .flatMap((place) => {
      let stopIds = trip.stopIds.map((id) => (id === placeId ? place.id : id));
      let schedule = buildSchedule(stopIds, trip.prefs, closedIds);
      if (schedule.issues.length) {
        const better = optimizeOrder(stopIds, trip.prefs, closedIds);
        if (!better) return [];
        stopIds = better; schedule = buildSchedule(stopIds, trip.prefs, closedIds);
      }
      const score = scorePlace(place, trip.prefs) + (place.category === old.category ? 8 : 0)
        + place.interests.filter((i) => old.interests.includes(i)).length * 3 - haversineKm(place.coords, old.coords) * 0.4;
      return [{ place, schedule, stopIds, score }];
    })
    .sort((a, b) => b.score - a.score)
    .map(({ place, schedule, stopIds }) => ({ place, schedule, stopIds }));
}

/** «المكان مغلق؟»: يستبدل المحطة بأفضل بديل صالح، أو يحذفها إن لم يوجد. */
export function handleClosed(trip: Trip, placeId: string): { trip: Trip; replacement: Place | null; message: string } {
  const closedIds = [...new Set([...trip.closedIds, placeId])];
  const name = getPlace(placeId)?.name ?? "المكان";
  const alt = alternatives(trip, placeId, closedIds)[0];
  if (alt) return {
    trip: withStops(trip, alt.stopIds, { closedIds }), replacement: alt.place,
    message: `استبدلنا ${name} بـ${alt.place.name}، والخطة ما زالت ضمن وقتك وميزانيتك.`,
  };
  const rest = trip.stopIds.filter((id) => id !== placeId);
  return {
    trip: withStops(trip, optimizeOrder(rest, trip.prefs, closedIds) ?? rest, { closedIds }), replacement: null,
    message: `لا يوجد بديل مفتوح يناسب وقتك وميزانيتك، فحذفنا ${name} من الخطة.`,
  };
}

/** يتحقق من اقتراح الذكاء الاصطناعي؛ يصلح الترتيب إن لزم، وإلا يعود للمخطط بالقواعد. */
export function planFromAI(prefs: Prefs, closedIds: string[], picks: { id: string; reason: string }[], aiUnmet: string[] = []): Trip {
  const valid = picks.filter((p, i) => getPlace(p.id) && !closedIds.includes(p.id) && picks.findIndex((q) => q.id === p.id) === i).slice(0, prefs.stops);
  const ids = valid.map((p) => p.id);
  const unmet = findUnmet(prefs.note, aiUnmet), rules = { ...planByRules(prefs, closedIds), unmet };
  if (ids.length < Math.min(prefs.stops, rules.stopIds.length) || !ids.length)
    return { ...rules, aiNote: "اقتراح الذكاء الاصطناعي لم يكتمل ضمن شروطك، فاستخدمنا المخطط بالقواعد." };
  let order: string[] | null = ids, aiNote: string | undefined;
  if (buildSchedule(ids, prefs, closedIds).issues.length) {
    order = optimizeOrder(ids, prefs, closedIds);
    aiNote = order ? "أعدنا ترتيب المحطات لتناسب ساعات العمل ووقتك." : "اقتراح الذكاء الاصطناعي تجاوز وقتك أو ميزانيتك، فاستخدمنا المخطط بالقواعد.";
  }
  if (!order) return { ...rules, aiNote };
  const reasons = reasonsFor(order, prefs);
  for (const p of valid) if (isSafeText(p.reason)) reasons[p.id] = p.reason.trim();
  return { prefs, stopIds: order, closedIds, reasons, source: "ai", aiNote, unmet, shortfall: order.length < prefs.stops ? rules.shortfall : null };
}
/** نص حر من النموذج: يُرفض إن حوى أرقامًا (أسعارًا أو ساعات أو تواريخ) أو كان فارغًا أو طويلًا. */
export const isSafeText = (s: string) => {
  const t = s.trim();
  return t.length > 0 && t.length <= 240 && !/\p{N}/u.test(t);
};
