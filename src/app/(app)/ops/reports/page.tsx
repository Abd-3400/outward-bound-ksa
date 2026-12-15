"use client";
import { useEffect, useState } from "react";
import { FileDown, FileSpreadsheet, FileText } from "lucide-react";
import { sb } from "@/lib/supabase";
import { api, download } from "@/lib/api";
import { useOps } from "@/lib/ops/data";
import { PageHeader, Field, useToast } from "@/components/ui";
import { Spinner } from "@/components/brand";
import { Empty, Kpi, Pick } from "@/components/ops/ui";
import type { ReportDoc, Section } from "@/lib/reports/doc";

const REPORTS: { key: string; title: string; hint: string; perm?: string }[] = [
  { key: "projects", title: "تقرير المشاريع", hint: "حالة كل مشروع، التقدم، الكورسات، المهام المفتوحة والمتأخرة" },
  { key: "courses", title: "تقرير الكورسات", hint: "الحالة، الجاهزية، قرار GO/NO-GO، المشاركون المخطط لهم" },
  { key: "dept_tasks", title: "مهام الأقسام", hint: "المفتوح والمتأخر والمتعطل والمنجز لكل قسم" },
  { key: "readiness", title: "تقرير الجاهزية", hint: "الكورسات القادمة ومتطلباتها المعلقة" },
  { key: "overdue", title: "المهام المتأخرة", hint: "المهام المتجاوزة لاستحقاقها وأيام التأخير" },
  { key: "finance", title: "الميزانيات والمصروفات", hint: "المعتمد والملتزم والفعلي والانحراف", perm: "finance.view" },
  { key: "development", title: "تقرير التطوير", hint: "مبادرات التطوير وتقدمها" },
  { key: "safety", title: "السلامة والمخاطر", hint: "سجل المخاطر والحوادث والإجراءات التصحيحية", perm: "safety.view" },
  { key: "monthly", title: "الأداء الشهري", hint: "مؤشرات الفترة واتجاه الإنجاز" },
];

/** Operations reports: pick, filter, preview, then export to Excel, CSV or PDF. Data follows the viewer's permissions. */
export default function OpsReportsPage() {
  const ops = useOps();
  const toast = useToast();
  const list = REPORTS.filter((r) => r.key !== "finance" && (!r.perm || ops.can(r.perm)));
  const [key, setKey] = useState("projects");
  const [f, setF] = useState({ from: "", to: "", project: "", department: "" });
  const [doc, setDoc] = useState<ReportDoc | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [projects, setProjects] = useState<{ id: string; label: string }[]>([]);
  useEffect(() => { sb().from("projects").select("id,project_code,project_name").is("deleted_at", null).order("project_code").limit(500)
    .then(({ data }) => setProjects((data ?? []).map((p) => ({ id: p.id, label: `${p.project_code} · ${p.project_name}` })))); }, []);
  const qs = (format: string) => `/api/ops/report?${new URLSearchParams({ type: key, format, ...Object.fromEntries(Object.entries(f).filter(([, v]) => v)) })}`;
  const preview = async () => {
    setBusy("json");
    try { setDoc(await api<ReportDoc>(qs("json"), "GET")); } catch (e) { toast((e as Error).message, "err"); setDoc(null); }
    setBusy(null);
  };
  useEffect(() => { setDoc(null); }, [key]);
  const exp = async (format: "xlsx" | "csv" | "pdf") => {
    setBusy(format);
    try { await download(qs(format), `report.${format}`); toast("تم التصدير ✓"); } catch (e) { toast((e as Error).message, "err"); }
    setBusy(null);
  };
  if (ops.ready && !ops.can("reports.view")) return <Empty title="ليست لديك صلاحية التقارير" />;
  const def = list.find((r) => r.key === key) ?? list[0];
  return (
    <div className="space-y-4">
      <PageHeader title="تقارير التشغيل" subtitle="كل تقرير يعرض ما تسمح لك صلاحياتك برؤيته، ويُصدَّر إلى Excel أو CSV أو PDF" />
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {list.map((r) => (
          <button key={r.key} type="button" onClick={() => setKey(r.key)}
            className={`card p-3 text-start transition ${key === r.key ? "ring-2 ring-navy" : "hover:bg-sand-light"}`}>
            <div className="font-bold text-navy">{r.title}</div><div className="text-xs text-muted">{r.hint}</div>
          </button>
        ))}
      </div>
      <div className="card grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-5">
        <Field label="من تاريخ"><input type="date" className="input" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></Field>
        <Field label="إلى تاريخ"><input type="date" className="input" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></Field>
        <Field label="المشروع"><Pick value={f.project || null} onChange={(v) => setF({ ...f, project: v ?? "" })} options={projects} empty="كل المشاريع" /></Field>
        <Field label="القسم"><Pick value={f.department || null} onChange={(v) => setF({ ...f, department: v ?? "" })} options={ops.deptOptions(f.department || null)} empty="كل الأقسام" /></Field>
        <div className="flex items-end"><button className="btn-primary w-full" disabled={!!busy} onClick={preview}>{busy === "json" ? "جارٍ…" : "عرض التقرير"}</button></div>
      </div>
      {doc && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <div className="me-auto"><h2 className="text-lg font-bold text-navy">{doc.title}</h2><p className="text-xs text-muted">{doc.subtitle} · {doc.filters.join(" · ")}</p></div>
            {ops.can("reports.export") ? <>
              <button className="btn-ghost btn-sm" disabled={!!busy} onClick={() => exp("xlsx")}><FileSpreadsheet className="h-4 w-4" /> Excel</button>
              <button className="btn-ghost btn-sm" disabled={!!busy} onClick={() => exp("csv")}><FileText className="h-4 w-4" /> CSV</button>
              <button className="btn-ghost btn-sm" disabled={!!busy} onClick={() => exp("pdf")}><FileDown className="h-4 w-4" /> {busy === "pdf" ? "جارٍ…" : "PDF"}</button>
            </> : <span className="text-xs text-muted">التصدير يتطلب صلاحية تصدير التقارير</span>}
          </div>
          {doc.sections.map((s, i) => <SectionView key={i} s={s} />)}
        </div>
      )}
      {!doc && busy !== "json" && <Empty title={def?.title ?? ""} hint="اختر عوامل التصفية ثم «عرض التقرير»." />}
      {busy === "json" && <Spinner />}
    </div>
  );
}

function SectionView({ s }: { s: Section }) {
  if (s.kind === "kpis") return (
    <div><h3 className="mb-2 text-sm font-bold">{s.title}</h3>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">{s.items.map((k) => <Kpi key={k.label} label={k.label} value={k.value} hint={k.hint} />)}</div></div>
  );
  if (s.kind === "text") return <div className="card p-4"><h3 className="mb-2 text-sm font-bold">{s.title}</h3><p className="whitespace-pre-wrap text-sm">{s.text}</p></div>;
  if (s.kind === "chart") {
    const max = Math.max(1, ...s.chart.series.flatMap((x) => x.values));
    return (
      <div className="card p-4"><h3 className="mb-3 text-sm font-bold">{s.title}</h3>
        <ul className="space-y-1.5 text-sm">{s.chart.labels.map((l, i) => (
          <li key={l} className="grid grid-cols-[9rem_1fr] items-center gap-2"><span className="truncate">{l}</span>
            <span className="space-y-0.5">{s.chart.series.map((se) => (
              <span key={se.name} className="flex items-center gap-2"><span className="h-2 rounded" style={{ width: `${(se.values[i] / max) * 100}%`, minWidth: 2, background: se.color ?? "#054B70" }} /><span className="text-xs">{se.values[i]}</span></span>
            ))}</span></li>
        ))}</ul>
        {s.chart.series.length > 1 && <p className="mt-2 text-xs text-muted">{s.chart.series.map((x) => x.name).join(" · ")}</p>}
      </div>
    );
  }
  return (
    <div className="card overflow-x-auto p-0">
      <h3 className="p-4 pb-2 text-sm font-bold">{s.title} <span className="text-xs font-normal text-muted">({s.rows.length})</span></h3>
      {!s.rows.length ? <p className="p-4 pt-0 text-sm text-muted">{s.empty ?? "لا توجد بيانات"}</p> : (
        <table className="w-full text-sm"><thead className="bg-sand-light text-xs text-muted"><tr>{s.columns.map((c) => <th key={c.key} className="px-3 py-2 text-start font-semibold">{c.label}</th>)}</tr></thead>
          <tbody className="divide-y divide-sand">{s.rows.slice(0, 500).map((r, i) => <tr key={i}>{s.columns.map((c) => <td key={c.key} className={`px-3 py-2 ${c.num ? "tabular-nums" : ""}`}>{r[c.key] == null ? "—" : String(r[c.key])}</td>)}</tr>)}</tbody></table>
      )}
      {s.rows.length > 500 && <p className="p-3 text-xs text-muted">يُعرض أول 500 صف؛ التصدير يتضمن كل الصفوف.</p>}
    </div>
  );
}
