"use client";
import { useState } from "react";
import { CloudRain, ExternalLink, RefreshCw } from "lucide-react";
import { sb } from "@/lib/supabase";
import { api } from "@/lib/api";
import { useLoad, useOps } from "@/lib/ops/data";
import type { OpsCourse } from "@/lib/ops/types";
import { Field, Modal, useToast } from "@/components/ui";
import { Spinner } from "@/components/brand";
import { Empty, fmtD, fmtDT } from "../ui";

type Day = { day: string; precip_mm: number | null; precip_prob: number | null; wind_kmh: number | null; gust_kmh: number | null; temp_max: number | null; temp_min: number | null; thunder: boolean; symbol: string | null; fetched_at: string };
type Risk = { day: string; day_no: number; code: string; label_ar: string; level: "red" | "amber"; advice: string | null; value: number; activities: string[] };
type Dec = { id: string; decision: "proceed" | "modify" | "postpone"; reason: string; decided_by: string | null; decided_at: string };

export const DECISION: Record<Dec["decision"], { label: string; cls: string }> = {
  proceed: { label: "استمرار", cls: "bg-forest/10 text-forest" },
  modify: { label: "تعديل البرنامج", cls: "bg-desert/15 text-desert" },
  postpone: { label: "تأجيل", cls: "bg-danger/10 text-danger" },
};
const NCM = "https://ncm.gov.sa/Ar/Weather/RegionWeather/Pages/default.aspx";

const sky = (s: string | null, thunder: boolean) => {
  if (thunder) return "⛈️";
  if (!s) return "—";
  if (s.includes("rain") || s.includes("sleet")) return "🌧️";
  if (s.includes("snow")) return "🌨️";
  if (s.includes("fog")) return "🌫️";
  if (s.includes("cloudy") && !s.includes("partly")) return "☁️";
  if (s.includes("partly") || s.includes("fair")) return "⛅";
  return "☀️";
};

export function Weather({ course }: { course: OpsCourse }) {
  const ops = useOps();
  const toast = useToast();
  const days = useLoad<Day[]>(() => sb().from("course_weather").select("*").eq("course_id", course.id).order("day"), [course.id]);
  const risks = useLoad<Risk[]>(() => sb().from("course_weather_risks").select("*").eq("course_id", course.id).order("day"), [course.id]);
  const decs = useLoad<Dec[]>(() => sb().from("weather_decisions").select("id,decision,reason,decided_by,decided_at").eq("course_id", course.id).order("decided_at", { ascending: false }), [course.id]);
  const site = useLoad<{ latitude: number | null; longitude: number | null; name: string } | null>(() => sb().from("sites").select("name,latitude,longitude").eq("id", course.location_id ?? "00000000-0000-0000-0000-000000000000").maybeSingle(), [course.location_id]);
  const [busy, setBusy] = useState(false);
  const [deciding, setDeciding] = useState(false);
  const canDecide = ops.can("safety.manage") || ops.can("readiness.decide");
  if (!days.data || !risks.data || !decs.data) return <Spinner />;
  const reload = () => { void days.reload(); void risks.reload(); void decs.reload(); };
  const refresh = async () => {
    setBusy(true);
    try { await api("/api/ops/weather", "POST", { course_id: course.id }); toast("حُدّثت التوقعات ✓"); reload(); }
    catch (e) { toast((e as Error).message, "err"); }
    setBusy(false);
  };
  const noCoords = !site.loading && (!site.data || site.data.latitude == null || site.data.longitude == null);
  const last = decs.data[0];
  const fetched = days.data[0]?.fetched_at;
  const red = risks.data.filter((r) => r.level === "red");
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <CloudRain className="h-5 w-5 text-navy" />
        <b>طقس الكورس</b>
        <span className="text-xs text-muted">{site.data?.name ? `الموقع: ${site.data.name}` : ""}{fetched ? ` · آخر تحديث ${fmtDT(fetched)}` : ""}</span>
        <span className="ms-auto flex flex-wrap gap-2">
          <a className="btn-ghost btn-sm" href={NCM} target="_blank" rel="noreferrer"><ExternalLink className="h-4 w-4" /> المركز الوطني للأرصاد</a>
          <button className="btn-ghost btn-sm" disabled={busy || noCoords} onClick={refresh}><RefreshCw className={`h-4 w-4 ${busy ? "animate-spin" : ""}`} /> تحديث الآن</button>
          {canDecide && risks.data.length > 0 && <button className="btn-primary btn-sm" onClick={() => setDeciding(true)}>قرار الطقس</button>}
        </span>
      </div>
      {noCoords && <div className="card border-desert/40 bg-desert/5 p-3 text-sm">موقع الكورس بلا إحداثيات، فلا يمكن جلب التوقعات. أضف خط العرض والطول في صفحة الموقع.</div>}

      {risks.data.length > 0 && (
        <div className={`card space-y-2 p-4 ${red.length ? "border-danger/40 bg-danger/5" : "border-desert/40 bg-desert/5"}`}>
          <div className="flex items-center gap-2 font-bold">{red.length ? "مخاطر طقس عالية" : "تنبيهات طقس"} ({risks.data.length})
            {last && <span className={`ms-auto rounded-full px-2 py-0.5 text-xs ${DECISION[last.decision].cls}`}>آخر قرار: {DECISION[last.decision].label}</span>}
            {!last && <span className="ms-auto text-xs text-danger">بانتظار قرار السلامة — بند «مراجعة الطقس» يمنع GO</span>}
          </div>
          <ul className="space-y-1 text-sm">
            {risks.data.map((r) => (
              <li key={r.day + r.code} className="flex flex-wrap gap-x-2">
                <span className={`font-bold ${r.level === "red" ? "text-danger" : "text-desert"}`}>●</span>
                <span>اليوم {r.day_no} ({fmtD(r.day)}): {r.label_ar}</span>
                {r.activities.length > 0 && <span className="text-xs text-muted">— الأنشطة: {r.activities.join("، ")}</span>}
                {r.advice && <span className="w-full ps-4 text-xs">{r.advice}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}

      {!days.data.length ? <Empty title="لا توجد توقعات بعد" hint="تُجلب التوقعات تلقائيًا قبل الكورس بتسعة أيام وتُحدَّث كل ثلاث ساعات، أو اضغط «تحديث الآن»." /> : (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-sand-light/60 text-xs text-muted"><tr>
              <th className="p-2 text-start">اليوم</th><th className="p-2">الحالة</th><th className="p-2">العظمى / الصغرى</th><th className="p-2">أمطار مم</th><th className="p-2">احتمال %</th><th className="p-2">الرياح / الهبات كم/س</th>
            </tr></thead>
            <tbody>
              {days.data.map((d) => {
                const n = Math.round((new Date(d.day).getTime() - new Date(course.start_date).getTime()) / 86400000) + 1;
                const flagged = risks.data!.some((r) => r.day === d.day);
                return (
                  <tr key={d.day} className={`border-t border-line ${flagged ? "bg-danger/5" : ""}`}>
                    <td className="p-2">{fmtD(d.day)} <span className="text-xs text-muted">{n >= 1 && n <= course.days ? `(اليوم ${n})` : ""}</span></td>
                    <td className="p-2 text-center text-lg">{sky(d.symbol, d.thunder)}</td>
                    <td className="p-2 text-center tabular-nums">{d.temp_max ?? "—"}° / {d.temp_min ?? "—"}°</td>
                    <td className="p-2 text-center tabular-nums">{d.precip_mm ?? "—"}</td>
                    <td className="p-2 text-center tabular-nums">{d.precip_prob ?? "—"}</td>
                    <td className="p-2 text-center tabular-nums">{d.wind_kmh ?? "—"} / {d.gust_kmh ?? "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-xs text-muted">مصدر التوقعات: MET Norway (رخصة CC BY 4.0). الغبار ومدى الرؤية، وكذلك الهبات واحتمال الأمطار لمواقع المملكة، غير متوفرة من هذا المصدر — راجع تنبيهات المركز الوطني للأرصاد.</p>

      {decs.data.length > 0 && (
        <div className="card p-4">
          <h3 className="mb-2 font-bold">سجل قرارات الطقس</h3>
          <ul className="space-y-2 text-sm">
            {decs.data.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center gap-2">
                <span className={`rounded-full px-2 py-0.5 text-xs ${DECISION[d.decision].cls}`}>{DECISION[d.decision].label}</span>
                <span className="flex-1">{d.reason}</span>
                <span className="text-xs text-muted">{ops.person(d.decided_by)} · {fmtDT(d.decided_at)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
      {deciding && <DecisionModal courseId={course.id} onClose={() => setDeciding(false)} onDone={() => { setDeciding(false); reload(); }} />}
    </div>
  );
}

function DecisionModal({ courseId, onClose, onDone }: { courseId: string; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [decision, setDecision] = useState<Dec["decision"]>("modify");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (reason.trim().length < 5) return toast("اكتب سبب القرار وما الذي سيتغير", "err");
    setBusy(true);
    const { error } = await sb().rpc("record_weather_decision", { p_course: courseId, p_decision: decision, p_reason: reason.trim() });
    setBusy(false);
    if (error) return toast(error.message, "err");
    toast("سُجّل قرار الطقس ✓"); onDone();
  };
  return (
    <Modal open title="قرار الطقس" onClose={onClose}>
      <div className="space-y-3">
        <div className="grid grid-cols-3 gap-2">
          {(Object.keys(DECISION) as Dec["decision"][]).map((k) => (
            <button key={k} type="button" onClick={() => setDecision(k)} className={`rounded-xl border p-2 text-sm font-bold ${decision === k ? DECISION[k].cls + " border-current" : "border-line"}`}>{DECISION[k].label}</button>
          ))}
        </div>
        <p className="text-xs text-muted">«استمرار» و«تعديل البرنامج» يجعلان بند مراجعة الطقس جاهزًا. «تأجيل» يبقيه غير جاهز ويُبلغ مدير التشغيل.</p>
        <Field label="السبب وما سيتغير"><textarea className="input min-h-24" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="مثال: نقل نشاط الوادي في اليوم 2 إلى الصباح الباكر واستبدال مسار السيل" /></Field>
        <div className="flex justify-end gap-2"><button className="btn-ghost btn-sm" onClick={onClose}>إلغاء</button><button className="btn-primary btn-sm" disabled={busy} onClick={save}>تسجيل القرار</button></div>
      </div>
    </Modal>
  );
}
