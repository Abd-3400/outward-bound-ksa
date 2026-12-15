"use client";
import { useState } from "react";
import { sb } from "@/lib/supabase";
import { useLoad, useOps } from "@/lib/ops/data";
import { useToast } from "@/components/ui";
import { Spinner } from "@/components/brand";

type Rule = { code: string; label_ar: string; metric: string; op: ">=" | "<="; threshold: number; level: "red" | "amber"; applies_to: string; advice: string | null; is_active: boolean; sort_order: number };

export const METRIC: Record<string, { label: string; unit: string }> = {
  precip_mm: { label: "كمية الأمطار", unit: "مم" }, precip_prob: { label: "احتمال الأمطار", unit: "%" }, wind_kmh: { label: "سرعة الرياح", unit: "كم/س" },
  gust_kmh: { label: "الهبات", unit: "كم/س" }, temp_max: { label: "العظمى", unit: "°م" }, temp_min: { label: "الصغرى", unit: "°م" }, thunder: { label: "عواصف رعدية", unit: "(1 = نعم)" },
};
export const WEATHER_TAGS: Record<string, string> = {
  all: "كل الأنشطة", wadi: "أودية ومجاري سيول", height: "مرتفعات وتسلق", water: "أنشطة مائية", long_walk: "مسير طويل", exposed: "مكشوف بلا ظل", overnight: "مبيت خارجي",
};

/** Safety's thresholds: which forecast values raise a weather alert, for which kind of activity. */
export function WeatherRules() {
  const ops = useOps();
  const toast = useToast();
  const edit = ops.can("safety.manage");
  const rules = useLoad<Rule[]>(() => sb().from("weather_rules").select("*").order("sort_order"), []);
  const [draft, setDraft] = useState<Rule | null>(null);
  if (!rules.data) return <Spinner />;
  const save = async (r: Rule) => {
    const { error } = await sb().from("weather_rules").upsert({ ...r, threshold: Number(r.threshold), updated_at: new Date().toISOString() });
    if (error) return toast(error.message, "err");
    toast("حُفظت القاعدة ✓"); setDraft(null); void rules.reload();
  };
  const del = async (code: string) => { const { error } = await sb().from("weather_rules").delete().eq("code", code); if (error) toast(error.message, "err"); else void rules.reload(); };
  return (
    <div className="space-y-3">
      <div className="card bg-sand-light/40 p-3 text-xs text-muted">تُجلب التوقعات لكل كورس قبل بدايته بتسعة أيام. إذا تجاوزت قيمة يوم ما حدّ قاعدة، وكان في ذلك اليوم نشاط من النوع المحدد، يُنشأ بند «مراجعة الطقس» الحرج في الجاهزية ويُنبَّه فريق السلامة وقائد الكورس قبل 72 ساعة. الأحمر يستدعي قرارًا، والأصفر للتنبيه.</div>
      {edit && <button className="btn-primary btn-sm" onClick={() => setDraft({ code: "", label_ar: "", metric: "precip_mm", op: ">=", threshold: 0, level: "amber", applies_to: "all", advice: "", is_active: true, sort_order: rules.data!.length + 1 })}>قاعدة جديدة</button>}
      {draft && <RuleForm value={draft} isNew={!rules.data.some((r) => r.code === draft.code) && !draft.code} onSave={save} onCancel={() => setDraft(null)} />}
      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-sand-light/60 text-xs text-muted"><tr><th className="p-2 text-start">القاعدة</th><th className="p-2">الشرط</th><th className="p-2">ينطبق على</th><th className="p-2">المستوى</th><th className="p-2 text-start">الإجراء المقترح</th><th className="p-2" /></tr></thead>
          <tbody>
            {rules.data.map((r) => (
              <tr key={r.code} className={`border-t border-line ${r.is_active ? "" : "opacity-50"}`}>
                <td className="p-2"><b>{r.label_ar}</b> <span className="text-xs text-muted" dir="ltr">{r.code}</span></td>
                <td className="p-2 text-center text-xs">{METRIC[r.metric]?.label} {r.op === ">=" ? "≥" : "≤"} {r.threshold} {METRIC[r.metric]?.unit}</td>
                <td className="p-2 text-center text-xs">{WEATHER_TAGS[r.applies_to]}</td>
                <td className="p-2 text-center"><span className={`rounded-full px-2 py-0.5 text-xs font-bold ${r.level === "red" ? "bg-danger/10 text-danger" : "bg-desert/15 text-desert"}`}>{r.level === "red" ? "أحمر" : "أصفر"}</span></td>
                <td className="p-2 text-xs">{r.advice}</td>
                <td className="p-2 whitespace-nowrap">{edit && <><button className="btn-ghost btn-sm" onClick={() => setDraft(r)}>تعديل</button><button className="btn-ghost btn-sm" onClick={() => void save({ ...r, is_active: !r.is_active })}>{r.is_active ? "إيقاف" : "تفعيل"}</button></>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {edit && draft && rules.data.some((r) => r.code === draft.code) && <button className="btn-ghost btn-sm text-danger" onClick={() => { void del(draft.code); setDraft(null); }}>حذف القاعدة «{draft.label_ar}»</button>}
    </div>
  );
}

function RuleForm({ value, isNew, onSave, onCancel }: { value: Rule; isNew: boolean; onSave: (r: Rule) => void; onCancel: () => void }) {
  const [v, setV] = useState(value);
  const toast = useToast();
  const ok = () => {
    if (!/^[A-Z0-9_]{3,}$/.test(v.code)) return toast("الرمز بالإنجليزية الكبيرة مثل RAIN_WADI", "err");
    if (v.label_ar.trim().length < 3) return toast("اكتب اسم القاعدة", "err");
    onSave(v);
  };
  return (
    <div className="card grid gap-2 p-4 text-sm sm:grid-cols-3">
      <label className="text-xs text-muted">الرمز<input className="input" dir="ltr" disabled={!isNew} value={v.code} onChange={(e) => setV({ ...v, code: e.target.value.toUpperCase() })} /></label>
      <label className="text-xs text-muted sm:col-span-2">الاسم<input className="input" value={v.label_ar} onChange={(e) => setV({ ...v, label_ar: e.target.value })} /></label>
      <label className="text-xs text-muted">المقياس<select className="input" value={v.metric} onChange={(e) => setV({ ...v, metric: e.target.value })}>{Object.entries(METRIC).map(([k, m]) => <option key={k} value={k}>{m.label}</option>)}</select></label>
      <label className="text-xs text-muted">الشرط<select className="input" value={v.op} onChange={(e) => setV({ ...v, op: e.target.value as Rule["op"] })}><option value=">=">أكبر من أو يساوي</option><option value="<=">أقل من أو يساوي</option></select></label>
      <label className="text-xs text-muted">الحد ({METRIC[v.metric]?.unit})<input className="input" type="number" value={v.threshold} onChange={(e) => setV({ ...v, threshold: Number(e.target.value) })} /></label>
      <label className="text-xs text-muted">ينطبق على<select className="input" value={v.applies_to} onChange={(e) => setV({ ...v, applies_to: e.target.value })}>{Object.entries(WEATHER_TAGS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      <label className="text-xs text-muted">المستوى<select className="input" value={v.level} onChange={(e) => setV({ ...v, level: e.target.value as Rule["level"] })}><option value="red">أحمر — يستدعي قرارًا</option><option value="amber">أصفر — تنبيه</option></select></label>
      <label className="text-xs text-muted sm:col-span-3">الإجراء المقترح<input className="input" value={v.advice ?? ""} onChange={(e) => setV({ ...v, advice: e.target.value })} /></label>
      <div className="flex gap-2 sm:col-span-3"><button className="btn-primary btn-sm" onClick={ok}>حفظ</button><button className="btn-ghost btn-sm" onClick={onCancel}>إلغاء</button></div>
    </div>
  );
}
