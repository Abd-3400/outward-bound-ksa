import { describe, expect, it } from "vitest";
import audio from "@/data/audio.json";
import { normalizeAr } from "@/lib/format";
import pronunciation from "@/data/pronunciation.json";
import { DEFAULT_PREFS, LANDMARKS, PLACES, SAMPLE_PREFS, getPlace, sanitizePrefs } from "@/lib/data";
import { applyOps, parseByRules } from "@/lib/chat";
import { alternatives, buildSchedule, handleClosed, isSafeText, optimizeOrder, planByRules, planFromAI, visitWindow } from "@/lib/planner";
import { placeIdFromQr } from "@/lib/qr";
import { matchFacts, spokenText } from "@/lib/story";
import { findUnmet } from "@/lib/unmet";
import type { Prefs } from "@/lib/types";

const P = (x: Partial<Prefs> = {}): Prefs => ({ ...DEFAULT_PREFS, ...x });
const ok = (ids: string[], p: Prefs, closed: string[] = []) => buildSchedule(ids, p, closed).issues;

describe("الميزانية", () => {
  it("الإجمالي = الدخول × الأشخاص + التنقل", () => {
    const s = buildSchedule(["hada-cable-car"], P({ people: 4, budget: 1000 }));
    expect(s.entryCost).toBe(getPlace("hada-cable-car")!.costPerPerson * 4);
    expect(s.totalCost).toBe(s.entryCost + s.travelCost);
  });
  it("يبلّغ عن التجاوز بالمبلغ الصحيح", () => {
    const p = P({ people: 4, budget: 100 }), s = buildSchedule(["hada-cable-car"], p);
    expect(s.issues.find((i) => i.kind === "budget")?.message).toContain(`${s.totalCost - 100} ريال`);
  });
  it("لا تتجاوز أي خطة الميزانية أو الوقت أو ساعات العمل عبر شروط متنوعة", () => {
    let n = 0;
    for (const budget of [0, 40, 150, 600]) for (const durationMin of [120, 300, 600]) for (const stops of [2, 3, 5]) for (const start of ["08:00", "16:00", "21:30"]) for (const transport of ["car", "taxi", "walk"] as const) {
      const p = P({ budget, durationMin, stops, start, transport }), t = planByRules(p);
      expect(ok(t.stopIds, p)).toEqual([]);
      expect(t.stopIds.length).toBeLessThanOrEqual(stops);
      if (t.stopIds.length < stops) expect(t.shortfall?.message).toBeTruthy();
      n++;
    }
    expect(n).toBe(324);
  }, 60_000);
  it("عند ضيق الميزانية يشرح السبب ويقترح تعديلًا يكفي فعلًا", () => {
    const p = P({ transport: "taxi", budget: 15, interests: [] }), t = planByRules(p);
    expect(t.shortfall?.message).toContain("أقل تكلفة");
    const fix = t.shortfall!.suggestions.find((s) => s.patch.budget)!;
    expect(planByRules({ ...p, ...fix.patch }).stopIds).toHaveLength(p.stops);
  });
  it("عند ضيق الوقت يقترح مدة تكفي فعلًا", () => {
    const p = P({ durationMin: 120, stops: 5 }), t = planByRules(p);
    const fix = t.shortfall!.suggestions.find((s) => s.patch.durationMin)!;
    expect(planByRules({ ...p, ...fix.patch }).stopIds).toHaveLength(5);
  });
});

describe("الإغلاق", () => {
  const museum = getPlace("shubra-palace")!, market = getPlace("rudaf-park")!;
  it("يرفض زيارة لا تنتهي قبل الإغلاق", () => { expect(visitWindow(museum, 18 * 60)).not.toBeNull(); expect(visitWindow(museum, 18 * 60 + 1)).toBeNull(); });
  it("ينتظر الافتتاح القريب فقط", () => { expect(visitWindow(museum, 8 * 60 + 30)?.wait).toBe(30); expect(visitWindow(museum, 7 * 60)).toBeNull(); });
  it("يتعامل مع الإغلاق عند منتصف الليل وما بعده", () => {
    expect(visitWindow(market, 22 * 60)).not.toBeNull(); expect(visitWindow(market, 23 * 60)).toBeNull();
    const late = { ...market, hours: { open: "18:00", close: "02:00" } };
    expect(visitWindow(late, 24 * 60 + 15)).not.toBeNull(); expect(visitWindow(late, 15)).not.toBeNull(); expect(visitWindow(late, 60)).toBeNull();
  });
  it("لا يختار المخطط مكانًا أُبلغ عن إغلاقه", () => { const first = planByRules(P()).stopIds[0]; expect(planByRules(P(), [first]).stopIds).not.toContain(first); });
  it("الجدول يعلّم المحطة المغلقة", () => expect(ok(["shubra-palace"], P({ start: "21:00" })).map((i) => i.kind)).toEqual(["closed"]));
});

describe("البديل", () => {
  it("«المكان مغلق؟» يستبدل كل محطة ببديل صالح ولا يعيد المغلق", () => {
    const t = planByRules(SAMPLE_PREFS);
    for (const id of t.stopIds) {
      const r = handleClosed(t, id);
      expect(r.replacement).not.toBeNull(); expect(r.trip.stopIds).not.toContain(id); expect(r.trip.closedIds).toContain(id);
      expect(r.trip.stopIds).toHaveLength(t.stopIds.length); expect(ok(r.trip.stopIds, r.trip.prefs, r.trip.closedIds)).toEqual([]);
    }
  });
  it("كل البدائل المعروضة ضمن القيود", () => { const t = planByRules(P()); for (const a of alternatives(t, t.stopIds[1])) expect(a.schedule.issues).toEqual([]); });
  it("يحذف المحطة بوضوح إذا لم يوجد بديل", () => {
    const t = planByRules(P()); const others = PLACES.map((p) => p.id).filter((id) => !t.stopIds.includes(id));
    const r = handleClosed({ ...t, closedIds: others }, t.stopIds[0]);
    expect(r.replacement).toBeNull(); expect(r.trip.stopIds).toHaveLength(t.stopIds.length - 1); expect(r.message).toContain("لا يوجد بديل");
  });
});

describe("حراسة مخرجات الذكاء الاصطناعي", () => {
  it("يتجاهل المعرّفات المختلقة ويعود للقواعد", () => { const t = planFromAI(P(), [], [{ id: "fake", reason: "x" }, { id: "rose-farm", reason: "جميل" }]); expect(t.source).toBe("rules"); expect(ok(t.stopIds, t.prefs)).toEqual([]); });
  it("لا يقبل خطة تتجاوز الميزانية", () => { const p = P({ budget: 100, stops: 2 }), t = planFromAI(p, [], [{ id: "hada-cable-car", reason: "ممتع" }, { id: "kar-village", reason: "ممتع" }]); expect(t.source).toBe("rules"); expect(ok(t.stopIds, p)).toEqual([]); });
  it("يستبدل أي سبب يحوي أرقامًا", () => {
    expect(isSafeText("بني عام ١٣٢٣")).toBe(false);
    const ids = planByRules(P()).stopIds, t = planFromAI(P(), [], ids.map((id) => ({ id, reason: "الدخول 5 ريالات" })));
    expect(t.source).toBe("ai"); for (const r of Object.values(t.reasons)) expect(r).not.toContain("5 ريالات");
  });
  it("ينظف المدخلات غير الصالحة", () => expect(sanitizePrefs({ budget: "x", stops: 99, start: "25:00", transport: "__proto__", people: -3, interests: ["roses", 1, "constructor"] })).toMatchObject({ budget: 300, stops: 5, start: "16:00", transport: "car", people: 1, interests: ["roses"] }));
});

describe("المحادثة بالقواعد", () => {
  const t = planByRules(SAMPLE_PREFS), run = (m: string) => applyOps(t, parseByRules(m, t));
  it("تحذف المحطة الثانية", () => expect(run("احذف المحطة الثانية").trip.stopIds).toEqual([t.stopIds[0], t.stopIds[2]]));
  it("تفهم الأرقام العربية في الميزانية", () => expect(run("الميزانية ١٨٠ ريال").trip.prefs.budget).toBe(180));
  it("تستبدل وتعلن الإغلاق", () => { expect(run("استبدل الأولى").trip.stopIds).not.toContain(t.stopIds[0]); expect(run("الأولى مغلقة").trip.closedIds).toEqual([t.stopIds[0]]); });
  it("لا تدّعي تنفيذ ما لا تفهمه", () => expect(run("مرحبا").changed).toBe(false));
  it("«أبغى أرخص» تخفض التكلفة فعلًا", () => {
    const p = P({ budget: 250, people: 2, companion: "couple", start: "16:00", interests: ["roses", "nature"] });
    for (const ids of [["rose-farm", "hada-viewpoint", "shafa-daka"], ["rose-factory", "hada-viewpoint", "hada-cable-car"]]) {
      const trip = { ...planByRules(p), stopIds: ids }, r = applyOps(trip, parseByRules("أبغى أرخص", trip));
      expect(r.changed, ids.join()).toBe(true);
      expect(buildSchedule(r.trip.stopIds, p).totalCost).toBeLessThan(buildSchedule(ids, p).totalCost);
    }
  });
  it("لا يكسر أي تعديل القيود", () => { for (const m of ["خطة أرخص", "أضف مكانًا للتسوق", "عندي ساعتين فقط", "يوم كامل"]) { const r = run(m); expect(ok(r.trip.stopIds, r.trip.prefs, r.trip.closedIds), m).toEqual([]); } });
});

describe("الطلب غير المتوفر", () => {
  it("ينبّه إلى المقهى في الخطة بالقواعد وبالذكاء الاصطناعي", () => {
    const p = P({ note: "نبي قهوة ومكان هادئ" });
    expect(planByRules(p).unmet).toEqual(["مقهى"]);
    expect(planFromAI(p, [], planByRules(p).stopIds.map((id) => ({ id, reason: "مناسب" })), ["قهوة"]).unmet).toEqual(["مقهى"]);
  });
  it("لا ينبّه إلى المتوفر أو المرفوض", () => { for (const n of ["", "نحب الغروب والأماكن الهادئة", "نبي مكان هادئ نشوف منه الغروب", "ما نبي مطاعم", "سوق وعسل وورد"]) expect(findUnmet(n), n).toEqual([]); });
  it("لا يقبل من النموذج إلا ما كتبه الزائر", () => expect(findUnmet("ودنا نجرب ركوب الخيل", ["ركوب الخيل", "غوص"])).toEqual(["ركوب الخيل"]));
  it("يبقى التنبيه بعد تعديل الخطة", () => { const t = planByRules(P({ note: "نبي كوفي" })); expect(handleClosed(t, t.stopIds[0]).trip.unmet).toEqual(["مقهى"]); expect(applyOps(t, [{ type: "replan" }]).trip.unmet).toEqual(["مقهى"]); });
});

describe("البيانات والقصص", () => {
  it("15 وجهة و3 معالم للكاميرا، وكل قصة لها مصدر", () => {
    expect(PLACES).toHaveLength(15); expect(new Set(PLACES.map((p) => p.id)).size).toBe(15); expect(LANDMARKS).toHaveLength(3);
    for (const p of PLACES) if (p.story) for (const f of p.story.facts) expect(p.story.sources.find((s) => s.id === f.sourceId)?.url).toMatch(/^https:/);
  });
  it("كل وجهة قابلة للوصول وحدها في وقت ما", () => { for (const p of PLACES) expect(["09:00", "16:00"].some((start) => optimizeOrder([p.id], P({ start, budget: 5000, durationMin: 600 }))), p.id).toBe(true); });
  it("التسجيل الصوتي يطابق النص المعروض", () => { for (const p of LANDMARKS) expect((audio as Record<string, string>)[p.id]).toBe(spokenText(p.story!)); });
  it("نسخة النطق بلا أرقام، وكلماتها هي كلمات النص المعروض", () => {
    for (const p of LANDMARKS) {
      const said = (pronunciation as Record<string, string>)[p.id], words = new Set(normalizeAr(said).split(" "));
      expect(said, p.id).not.toMatch(/\p{N}|هجرية|ميلادية/u);
      for (const w of normalizeAr(spokenText(p.story!)).split(" ")) if (!/\d|^هجريه$|^ميلاديه$/.test(w)) expect(words.has(w), `${p.id}: ${w}`).toBe(true);
    }
    expect(pronunciation["shubra-palace"]).toContain("مَعْلَم");
  });
  it("يجيب من النص، وإلا قائمة فارغة", () => {
    const s = getPlace("shubra-palace")!.story!;
    expect(matchFacts(s, "كم غرفة في القصر؟").map((f) => f.id)).toEqual(["f5"]);
    expect(matchFacts(s, "متى بني القصر؟")[0].id).toBe("f2");
    expect(matchFacts(s, "كم سعر التذكرة؟")).toEqual([]); expect(matchFacts(s, "هل فيه مواقف سيارات؟")).toEqual([]);
  });
  it("رمز QR لا يقبل إلا صفحات الأماكن", () => { expect(placeIdFromQr("https://x.app/place/souq-okaz")).toBe("souq-okaz"); expect(placeIdFromQr("https://evil.com/")).toBeNull(); expect(placeIdFromQr("/place/unknown")).toBeNull(); });
});
