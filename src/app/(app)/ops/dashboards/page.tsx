"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ExternalLink, Target } from "lucide-react";
import { sb } from "@/lib/supabase";
import { useAuth } from "@/lib/auth";
import { useQueryParam } from "@/lib/hooks";
import { useLoad, useOps } from "@/lib/ops/data";
import { todayRiyadh } from "@/lib/ops/labels";
import { Field, Modal, PageHeader, useToast } from "@/components/ui";
import { Spinner } from "@/components/brand";
import { Empty, Tabs, fmtD } from "@/components/ops/ui";
import { MainKpi, SmallKpi, TONE, fmtV, type KpiV } from "@/components/ops/kpi";
import { AlertList, type AlertV } from "@/components/ops/alerts";

type Row = Record<string, unknown>;
interface Dash { main: KpiV; support: KpiV[]; more?: KpiV[]; alerts: AlertV[]; lists: { title: string; kind: string; rows: Row[] }[] }

const DIRS = [
  { code: "OPS", label: "مكتب مدير التشغيل" },
  { code: "PRG", label: "البرامج والمشاريع" },
  { code: "INS", label: "المدربون" },
  { code: "PTC", label: "المشاركون" },
  { code: "SAS", label: "المواقع والسلامة" },
  { code: "LGS", label: "الدعم اللوجستي" },
] as const;
type Code = (typeof DIRS)[number]["code"];

const PERIODS = [
  { key: "30", label: "آخر 30 يومًا" },
  { key: "90", label: "آخر 90 يومًا" },
  { key: "year", label: "هذه السنة" },
] as const;
const addDays = (d: string, n: number) => { const x = new Date(d + "T00:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };


export default function DashboardsPage() {
  const ops = useOps();
  const router = useRouter();
  const { profile } = useAuth();
  const qd = useQueryParam("d") as Code | null;
  const [allowed, setAllowed] = useState<Code[] | null>(null);
  const [period, setPeriod] = useState<string>("90");
  const [editTargets, setEditTargets] = useState(false);

  useEffect(() => {
    if (!ops.ready) return;
    Promise.all(DIRS.map((d) => sb().rpc("can_open_dashboard", { p_code: d.code }).then(({ data }) => (data ? d.code : null))))
      .then((x) => setAllowed(x.filter(Boolean) as Code[]));
  }, [ops.ready]);

  const myDir = useMemo(() => {
    const me = ops.people.find((p) => p.id === profile?.id);
    return (ops.directorateOf(me?.department_id)?.code ?? null) as Code | null;
  }, [ops, profile]);
  const code: Code | null = allowed ? (qd && allowed.includes(qd) ? qd : myDir && allowed.includes(myDir) ? myDir : allowed[0] ?? null) : null;

  const today = todayRiyadh();
  const from = period === "year" ? `${today.slice(0, 4)}-01-01` : addDays(today, -Number(period));
  // the dashboards also look ahead (upcoming courses, weather, staffing)
  const to = addDays(today, 30);
  const d = useLoad<Dash>(() => sb().rpc("directorate_dashboard", { p_code: code ?? "OPS", p_from: from, p_to: to }) as never, [code, from, to]);

  if (!ops.ready || allowed === null) return <Spinner />;
  if (!allowed.length || !code) return <Empty title="لا توجد لوحة متاحة لك" hint="اللوحات تظهر لأعضاء كل إدارة ولمن لديه صلاحية التقارير." />;
  const x = d.data;
  return (
    <div className="space-y-4">
      <PageHeader title="لوحات الإدارات" subtitle="ما يحتاج تدخلًا أولًا، ثم المؤشر الأهم لكل إدارة ومؤشراتها المساندة"
        actions={ops.can("settings.manage") && <button className="btn-ghost btn-sm" onClick={() => setEditTargets(true)}><Target className="h-4 w-4" /> الأهداف</button>} />
      {allowed.length > 1 && (
        <Tabs tabs={DIRS.filter((t) => allowed.includes(t.code)).map((t) => ({ key: t.code, label: t.label }))} value={code}
          onChange={(k) => router.replace(`/ops/dashboards?d=${k}`)} />
      )}
      <div className="flex flex-wrap items-center gap-2">
        {PERIODS.map((p) => (
          <button key={p.key} onClick={() => setPeriod(p.key)} className={`rounded-full px-3 py-1.5 text-sm font-semibold ${period === p.key ? "bg-navy text-white" : "bg-sand-light text-ink"}`}>{p.label}</button>
        ))}
        <span className="ms-auto text-xs text-muted">القوائم القادمة تشمل الـ 30 يومًا القادمة</span>
      </div>

      {d.error && <div className="card p-4 text-danger">{d.error}</div>}
      {d.loading && !x ? <Spinner /> : x && (
        <>
          <AlertList live={x.alerts} dir={code} />
          <MainKpi k={x.main} />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">{x.support.map((k) => <SmallKpi key={k.label} k={k} />)}</div>
          {!!x.more?.length && (
            <details className="card p-3">
              <summary className="cursor-pointer text-sm font-semibold text-navy">تفاصيل: مؤشرات أخرى ({x.more.length})</summary>
              <div className="mt-3 grid grid-cols-2 gap-3 lg:grid-cols-4">{x.more.map((k) => <SmallKpi key={k.label} k={k} />)}</div>
            </details>
          )}
          {code === "SAS" && (
            <div className="card flex flex-wrap items-center gap-2 p-3 text-sm">
              <span className="text-muted">التحذيرات الرسمية:</span>
              <a className="inline-flex items-center gap-1 font-semibold text-navy underline" href="https://ncm.gov.sa" target="_blank" rel="noreferrer">المركز الوطني للأرصاد <ExternalLink className="h-3.5 w-3.5" /></a>
              <span className="text-muted">· توقعات الكورسات من معهد الأرصاد النرويجي (met.no) وتتحدّث كل 3 ساعات · <Link className="underline" href="/ops/safety?tab=weather">قواعد الطقس</Link></span>
            </div>
          )}
          {x.lists.map((l) => <ListBlock key={l.title} title={l.title} kind={l.kind} rows={l.rows} />)}
        </>
      )}
      {editTargets && x && <Targets keys={[x.main.key, ...x.support.map((s) => s.key), ...(x.more ?? []).map((s) => s.key)].filter(Boolean) as string[]} onClose={() => { setEditTargets(false); void d.reload(); }} />}
    </div>
  );
}

// ------------------------------------------------------------------ lists
type Col = { k: string; l: string; fmt?: (v: unknown, r: Row) => React.ReactNode; link?: (r: Row) => string };
const n = (v: unknown) => (v == null ? "—" : typeof v === "number" ? v.toLocaleString("en") : String(v));
const score = (v: unknown) => (v == null ? "—" : <span className={`tabular-nums font-semibold ${Number(v) >= 4 ? "text-forest" : Number(v) >= 3.5 ? "text-warn" : "text-danger"}`}>{Number(v).toFixed(2)}</span>);
const pctF = (v: unknown) => (v == null ? "—" : `${v}%`);
const LEVEL: Record<string, string> = { red: "أحمر", amber: "أصفر" };
const DECISION: Record<string, string> = { proceed: "نكمل", modify: "تعديل الأنشطة", postpone: "تأجيل" };
const ROLE_AR: Record<string, string> = { lead: "رئيسي", assistant: "مساعد", safety: "سلامة", specialist: "متخصص" };
const SUP_CAT: Record<string, string> = { transport: "نقل", accommodation: "سكن", catering: "إعاشة", equipment: "معدات", venue: "مكان", medical: "طبي", services: "خدمات", other: "أخرى" };

const COLS: Record<string, Col[]> = {
  directorates: [
    { k: "name", l: "الإدارة", link: (r) => `/ops/dashboards?d=${r.code}` },
    { k: "main", l: "المؤشر الأهم", fmt: (v) => (v as KpiV)?.label },
    { k: "value", l: "القيمة", fmt: (_, r) => { const m = r.main as KpiV; return <span className={`font-bold tabular-nums ${TONE[m?.status ?? "none"].text}`}>{fmtV(m?.value, m?.unit)}</span>; } },
    { k: "status", l: "الحالة", fmt: (_, r) => TONE[(r.main as KpiV)?.status ?? "none"].label },
  ],
  activities: [
    { k: "name", l: "النشاط" }, { k: "courses", l: "كورسات" }, { k: "responses", l: "ردود" },
    { k: "benefit", l: "الاستفادة", fmt: score }, { k: "enjoyment", l: "المتعة", fmt: score }, { k: "success", l: "نجاحه (المدرب)", fmt: score }, { k: "overall", l: "التقييم", fmt: score },
  ],
  requests: [
    { k: "code", l: "الكود" }, { k: "name", l: "الطلب", link: (r) => `/ops/project?id=${r.id}` }, { k: "entity", l: "الجهة" },
    { k: "requested", l: "دفعات مطلوبة" }, { k: "planned", l: "مخططة", fmt: (v, r) => <span className={r.requested && Number(v) < Number(r.requested) ? "font-bold text-warn" : ""}>{n(v)}</span> },
  ],
  instructors: [
    { k: "name", l: "المدرب", link: (r) => `/ops/instructor?id=${r.id}` }, { k: "courses", l: "كورسات" }, { k: "score", l: "التقييم", fmt: score },
    { k: "strength", l: "نقطة القوة" }, { k: "weakness", l: "نقطة الضعف" },
  ],
  participant_courses: [
    { k: "name", l: "الكورس", link: (r) => `/ops/course?id=${r.id}` }, { k: "start_date", l: "البداية", fmt: (v) => fmtD(v as string) },
    { k: "attended", l: "الحاضرون" }, { k: "responses", l: "ردود الاستبيان" }, { k: "satisfaction", l: "الرضا", fmt: score }, { k: "improvement", l: "نسبة التحسن", fmt: pctF },
  ],
  weather: [
    { k: "course", l: "الكورس", link: (r) => `/ops/course?id=${r.course_id}&tab=weather` }, { k: "day", l: "اليوم", fmt: (v) => fmtD(v as string) },
    { k: "rule", l: "الخطر" }, { k: "level", l: "المستوى", fmt: (v) => <span className={v === "red" ? "font-bold text-danger" : "font-bold text-warn"}>{LEVEL[v as string]}</span> },
    { k: "activities", l: "الأنشطة المتأثرة", fmt: (v) => ((v as string[])?.length ? (v as string[]).join("، ") : "كل الأنشطة") },
    { k: "advice", l: "الإجراء" }, { k: "decision", l: "القرار", fmt: (v) => (v ? DECISION[v as string] : <span className="font-semibold text-danger">بانتظار قرار</span>) },
  ],
  incidents: [{ k: "type", l: "النوع" }, { k: "site", l: "الموقع" }, { k: "n", l: "العدد" }, { k: "serious", l: "جسيمة" }],
  suppliers: [
    { k: "name", l: "المورد" }, { k: "category", l: "الفئة", fmt: (v) => SUP_CAT[v as string] ?? n(v) }, { k: "courses", l: "كورسات" },
    { k: "issues", l: "مرات التقصير", fmt: (v) => <span className={Number(v) > 0 ? "font-bold text-danger" : ""}>{n(v)}</span> },
  ],
  calls: [
    { k: "name", l: "الكورس", link: (r) => `/ops/calls?id=${r.id}` }, { k: "start_date", l: "البداية", fmt: (v) => fmtD(v as string) },
    { k: "role", l: "الدور", fmt: (v) => ROLE_AR[v as string] ?? n(v) }, { k: "needed", l: "المطلوب" }, { k: "invited", l: "دُعي" },
    { k: "available", l: "متاح" }, { k: "selected", l: "اختير", fmt: (v, r) => <span className={Number(v) < Number(r.needed) ? "font-bold text-warn" : "font-bold text-forest"}>{n(v)}</span> }, { k: "wave", l: "الدفعة" },
  ],
  collaborators: [
    { k: "name", l: "المتعاون", link: (r) => `/ops/instructor?id=${r.id}` }, { k: "score", l: "التقييم", fmt: score },
    { k: "courses", l: "كورسات مقيّمة" }, { k: "answered", l: "يرد على النداء", fmt: pctF }, { k: "dropped", l: "اعتذر بعد التأكيد" },
  ],
  equipment: [{ k: "name", l: "المعدة" }, { k: "courses", l: "كورسات" }, { k: "damaged", l: "تالف" }, { k: "lost", l: "مفقود" }],
};
const EMPTY: Record<string, string> = {
  activities: "لا توجد تقييمات أنشطة في الفترة. تأتي من استبيان المشارك وتقرير قائد الكورس.",
  instructors: "لا توجد تقييمات مدربين في الفترة.",
  participant_courses: "لا توجد كورسات في الفترة.",
  weather: "لا توجد مخاطر طقس في الأيام القادمة.",
  incidents: "لا توجد حوادث في الفترة.",
  suppliers: "لا توجد تقييمات موردين بعد. تأتي من التقرير اللوجستي لقائد الكورس.",
  equipment: "لا توجد معدات تتكرر مشاكلها.",
  calls: "لا توجد نداءات مفتوحة.",
  collaborators: "لا يوجد متعاونون في هذه القائمة.",
};

function ListBlock({ title, kind, rows }: { title: string; kind: string; rows: Row[] }) {
  const cols = COLS[kind] ?? Object.keys(rows[0] ?? {}).map((k) => ({ k, l: k }));
  return (
    <section className="card overflow-x-auto p-0">
      <h3 className="border-b border-sand px-4 py-2.5 text-sm font-bold">{title}</h3>
      {!rows.length ? <p className="p-4 text-center text-sm text-muted">{EMPTY[kind] ?? "لا توجد بيانات"}</p> : (
        <table className="w-full min-w-[560px] text-sm">
          <thead className="bg-sand-light text-xs text-muted"><tr>{cols.map((c) => <th key={c.k} className="p-2 text-start font-semibold">{c.l}</th>)}</tr></thead>
          <tbody>
            {rows.slice(0, 50).map((r, i) => (
              <tr key={i} className="border-t border-sand">
                {cols.map((c) => {
                  const v = c.fmt ? c.fmt(r[c.k], r) : n(r[c.k]);
                  return <td key={c.k} className="p-2">{c.link ? <Link className="font-semibold text-navy hover:underline" href={c.link(r)}>{v}</Link> : v}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

function Targets({ keys, onClose }: { keys: string[]; onClose: () => void }) {
  const toast = useToast();
  const t = useLoad<{ key: string; label_ar: string; target: number; direction: string; unit: string }[]>(() => sb().from("kpi_targets").select("*").in("key", keys), [keys.join()]);
  const [v, setV] = useState<Record<string, string>>({});
  const save = async () => {
    for (const [key, val] of Object.entries(v)) {
      if (val === "" || isNaN(Number(val))) continue;
      const { error } = await sb().from("kpi_targets").update({ target: Number(val), updated_at: new Date().toISOString() }).eq("key", key);
      if (error) return toast(error.message, "err");
    }
    toast("تم حفظ الأهداف ✓"); onClose();
  };
  return (
    <Modal open onClose={onClose} title="أهداف هذه اللوحة" footer={<><button className="btn-primary flex-1" onClick={save}>حفظ</button><button className="btn-ghost" onClick={onClose}>إلغاء</button></>}>
      <p className="mb-3 text-xs text-muted">الأهداف مقترحة. يُنصح بقياس أول 3 أشهر ثم تثبيت الأهداف على أرقام واقعية.</p>
      {!t.data ? <Spinner /> : (
        <div className="grid gap-3">
          {t.data.map((x) => (
            <Field key={x.key} label={`${x.label_ar} (${x.direction === "lower" ? "الأقل أفضل" : "الأعلى أفضل"}${x.unit ? ` · ${x.unit}` : ""})`}>
              <input className="input tabular-nums" dir="ltr" type="number" step="0.1" value={v[x.key] ?? String(x.target)} onChange={(e) => setV({ ...v, [x.key]: e.target.value })} />
            </Field>
          ))}
        </div>
      )}
    </Modal>
  );
}
