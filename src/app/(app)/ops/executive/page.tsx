"use client";
import { useState } from "react";
import Link from "next/link";
import { sb } from "@/lib/supabase";
import { useLoad, useOps } from "@/lib/ops/data";
import { PROJECT_STATUS, money, todayRiyadh } from "@/lib/ops/labels";
import type { ProjectStatus } from "@/lib/ops/types";
import { PageHeader } from "@/components/ui";
import { Spinner } from "@/components/brand";
import { Kpi } from "@/components/ops/ui";
import { SmallKpi, type KpiV } from "@/components/ops/kpi";

type Row = Record<string, string | number | null>;
type Summary = {
  period: { from: string; to: string; working_days: number };
  can_finance: boolean; can_safety: boolean;
  delivery: { courses: number; completed: number; running: number; cancelled: number; no_go: number; course_days: number; participants: number };
  satisfaction: { responses: number; average: number | null; by_course: Row[] };
  instructors: { active: number; assigned_days: number; utilization: number | null; list: Row[] };
  pipeline: { status: ProjectStatus; n: number; value: number | null }[];
  finance: null | { contracts_won: number; spent_period: number; committed_open: number; missing_contract_value: number; by_client: Row[]; by_project: Row[] };
  quality: { tasks_completed: number; tasks_on_time: number; tasks_overdue_now: number };
  safety: null | { incidents: number; serious: number; open_actions: number };
};

type Org = {
  capacity: { courses: number; participants: number; spare_days: number; instructors: number; work_days: number; per_course: number; per_participants: number };
  participant_days: number; full_delivery: KpiV; improvement: KpiV; incident_rate: KpiV;
};

const PERIODS = [
  { key: "month", label: "هذا الشهر" },
  { key: "quarter", label: "هذا الربع" },
  { key: "year", label: "هذه السنة" },
  { key: "custom", label: "فترة محددة" },
] as const;

function range(key: string, from: string, to: string): [string, string] {
  const t = todayRiyadh();
  const [y, m] = t.split("-").map(Number);
  const pad = (n: number) => String(n).padStart(2, "0");
  if (key === "month") return [`${y}-${pad(m)}-01`, t];
  if (key === "quarter") return [`${y}-${pad(Math.floor((m - 1) / 3) * 3 + 1)}-01`, t];
  if (key === "year") return [`${y}-01-01`, t];
  return [from || t, to || t];
}
const pct = (a: number, b: number) => (b > 0 ? `${Math.round((100 * a) / b)}%` : "—");
const num = (n: number | null | undefined) => (n == null ? "—" : Number(n).toLocaleString("ar-SA-u-nu-latn"));

export default function ExecutivePage() {
  const ops = useOps();
  const [period, setPeriod] = useState<string>("quarter");
  const [cf, setCf] = useState(""); const [ct, setCt] = useState("");
  const [from, to] = range(period, cf, ct);
  const q = useLoad<Summary>(() => sb().rpc("executive_summary", { p_from: from, p_to: to }), [from, to]);
  const org = useLoad<Org>(() => sb().rpc("org_kpis", { p_from: from, p_to: to }) as never, [from, to]);

  if (!ops.can("reports.view")) return <div className="card p-6 text-center text-muted">هذه اللوحة تحتاج صلاحية التقارير.</div>;
  const s = q.data;

  return (
    <div className="space-y-5">
      <PageHeader title="لوحة الإدارة العليا" subtitle="السعة المتاحة، والتنفيذ الكامل، وأثر البرامج، والسلامة — ثم تفاصيل الفترة المختارة" />

      <div className="card flex flex-wrap items-end gap-2 p-3">
        {PERIODS.map((p) => (
          <button key={p.key} onClick={() => setPeriod(p.key)} className={`rounded-full px-3 py-1.5 text-sm font-semibold ${period === p.key ? "bg-navy text-white" : "bg-sand-light text-ink"}`}>{p.label}</button>
        ))}
        {period === "custom" && (
          <div className="flex gap-2">
            <input type="date" className="input h-9 w-40" value={cf} onChange={(e) => setCf(e.target.value)} aria-label="من" />
            <input type="date" className="input h-9 w-40" value={ct} onChange={(e) => setCt(e.target.value)} aria-label="إلى" />
          </div>
        )}
        <span className="ms-auto text-xs text-muted" dir="ltr">{from} → {to}</span>
      </div>

      {q.error && <div className="card p-4 text-danger">{q.error}</div>}
      {q.loading && !s && <Spinner />}
      {org.data && (
        <>
          <section className="card border-2 border-navy/20 p-5">
            <div className="text-xs font-semibold text-muted">السعة المتاحة للأشهر الثلاثة القادمة</div>
            <div className="mt-1 flex flex-wrap items-end gap-x-6 gap-y-1">
              <span className="text-4xl font-bold tabular-nums text-forest">{num(org.data.capacity.courses)}</span><span className="pb-1 text-sm">كورس إضافي تقريبًا</span>
              <span className="text-2xl font-bold tabular-nums text-navy">{num(org.data.capacity.participants)}</span><span className="pb-1 text-sm">مشارك</span>
            </div>
            <p className="mt-2 text-xs text-muted">
              {num(org.data.capacity.instructors)} مدرب نشط × {num(org.data.capacity.work_days)} يوم عمل × إشغال مستهدف 70%، ناقص الأيام المسندة = {num(org.data.capacity.spare_days)} يوم-مدرب متاح.
              الكورس المعتاد يحتاج {org.data.capacity.per_course} يوم-مدرب و{num(org.data.capacity.per_participants)} مشاركًا. تقدير للتخطيط، لا يشمل سعة المواقع.
            </p>
          </section>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <SmallKpi k={{ label: "أيام-المشاركين المنفذة", value: org.data.participant_days, status: "none", hint: "عدد الحاضرين × أيام الكورس" }} />
            <SmallKpi k={org.data.full_delivery} />
            <SmallKpi k={org.data.improvement} />
            <SmallKpi k={org.data.incident_rate} />
          </div>
        </>
      )}
      {s && (
        <>
          <Section title="التنفيذ">
            <Kpi label="كورسات في الفترة" value={num(s.delivery.courses)} href="/ops/courses" />
            <Kpi label="مكتملة" value={num(s.delivery.completed)} tone="forest" />
            <Kpi label="جارية الآن" value={num(s.delivery.running)} />
            <Kpi label="أيام تدريب" value={num(s.delivery.course_days)} />
            <Kpi label="المشاركون" value={num(s.delivery.participants)} />
            <Kpi label="ملغاة / لم تنطلق" value={`${num(s.delivery.cancelled)} / ${num(s.delivery.no_go)}`} tone={s.delivery.cancelled + s.delivery.no_go ? "warn" : "muted"} />
          </Section>

          <Section title="رضا المشاركين">
            <Kpi label="متوسط الرضا (من 5)" value={s.satisfaction.average ?? "—"} tone={s.satisfaction.average == null ? "muted" : s.satisfaction.average >= 4 ? "forest" : s.satisfaction.average >= 3 ? "warn" : "danger"} />
            <Kpi label="عدد الردود" value={num(s.satisfaction.responses)} />
            <Table className="col-span-full" empty="لا توجد ردود رضا في هذه الفترة" rows={s.satisfaction.by_course}
              cols={[{ k: "name", l: "الكورس", link: (r) => `/ops/course?id=${r.id}` }, { k: "n", l: "الردود" }, { k: "avg", l: "المتوسط" }]} />
          </Section>

          <Section title="المدربون">
            <Kpi label="نسبة الإشغال" value={s.instructors.utilization == null ? "—" : `${s.instructors.utilization}%`} hint={`من ${s.period.working_days} يوم عمل`} />
            <Kpi label="المدربون النشطون" value={num(s.instructors.active)} href="/ops/instructors" />
            <Kpi label="أيام مسندة" value={num(s.instructors.assigned_days)} />
            <Table className="col-span-full" empty="لا يوجد مدربون مسجلون بعد" rows={s.instructors.list.slice(0, 15)}
              cols={[{ k: "name", l: "المدرب", link: (r) => `/ops/instructor?id=${r.id}` }, { k: "days", l: "أيام مؤكدة" }, { k: "pct", l: "الإشغال %" }]} />
          </Section>

          <Section title="طلبات التشغيل">
            {s.pipeline.length === 0 && <p className="col-span-full text-sm text-muted">لا توجد طلبات تشغيل بعد.</p>}
            {s.pipeline.map((p) => (
              <Kpi key={p.status} label={PROJECT_STATUS[p.status]?.label ?? p.status} value={num(p.n)} href={`/ops/projects?status=${p.status}`} tone={p.status === "cancelled" ? "muted" : "navy"} />
            ))}
          </Section>

          <Section title="الانضباط والسلامة">
            <Kpi label="إنجاز المهام في وقتها" value={pct(s.quality.tasks_on_time, s.quality.tasks_completed)} hint={`${num(s.quality.tasks_completed)} مهمة مكتملة`} />
            <Kpi label="مهام متأخرة الآن" value={num(s.quality.tasks_overdue_now)} tone={s.quality.tasks_overdue_now ? "danger" : "forest"} href="/ops/tasks?f=overdue" />
            {s.safety && <>
              <Kpi label="حوادث في الفترة" value={num(s.safety.incidents)} href="/ops/safety" tone={s.safety.incidents ? "warn" : "forest"} />
              <Kpi label="حوادث جسيمة" value={num(s.safety.serious)} tone={s.safety.serious ? "danger" : "forest"} />
              <Kpi label="إجراءات تصحيحية مفتوحة" value={num(s.safety.open_actions)} />
            </>}
          </Section>
        </>
      )}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="mb-2 font-bold text-navy">{title}</h2>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">{children}</div>
    </section>
  );
}

type Col = { k: string; l: string; money?: boolean; link?: (r: Row) => string };
function Table({ rows, cols, empty, title, className = "" }: { rows: Row[]; cols: Col[]; empty: string; title?: string; className?: string }) {
  return (
    <div className={`card overflow-x-auto p-0 ${className}`}>
      {title && <div className="border-b border-sand px-3 py-2 text-sm font-bold">{title}</div>}
      {rows.length === 0 ? <p className="p-4 text-center text-sm text-muted">{empty}</p> : (
        <table className="w-full text-sm">
          <thead className="bg-sand-light text-xs text-muted"><tr>{cols.map((c) => <th key={c.k} className="p-2 text-start font-semibold">{c.l}</th>)}</tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={String(r.id ?? i)} className="border-t border-sand">
                {cols.map((c) => {
                  const v = r[c.k];
                  const txt = c.money ? money(v as number | null) : v == null ? "—" : typeof v === "number" ? num(v) : String(v);
                  const neg = c.k.startsWith("margin") && typeof v === "number" && v < 0;
                  return <td key={c.k} className={`p-2 ${neg ? "font-bold text-danger" : ""}`}>{c.link ? <Link className="text-navy underline" href={c.link(r)}>{txt}</Link> : txt}</td>;
                })}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
