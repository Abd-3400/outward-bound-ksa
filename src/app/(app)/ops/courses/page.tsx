"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { LayoutGrid, List, Plus } from "lucide-react";
import { sb } from "@/lib/supabase";
import { useQueryParam } from "@/lib/hooks";
import { likeQ, range, useLoad, useOps } from "@/lib/ops/data";
import type { CourseLifecycle, OpsCourse } from "@/lib/ops/types";
import { COURSE_STATUS, todayRiyadh } from "@/lib/ops/labels";
import { PageHeader } from "@/components/ui";
import { Spinner } from "@/components/brand";
import { Crumbs, Empty, Pager, Pill, SearchBox, fmtD } from "@/components/ops/ui";
import { CourseForm } from "@/components/ops/forms";

type Row = OpsCourse & { projects: { project_code: string; project_name: string } | null; programs: { name: string; program_code: string } | null };
const OPEN: CourseLifecycle[] = ["draft", "planning", "preparation", "readiness_review", "ready", "go", "no_go", "in_progress"];

export default function CoursesPage() {
  const ops = useOps();
  const router = useRouter();
  const st = useQueryParam("status");
  const when = useQueryParam("when");
  const [view, setView] = useState<"list" | "board">("list");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState(st ?? (when ? "" : "open"));
  const [period, setPeriod] = useState(when ?? "");
  const [linked, setLinked] = useState("ops");
  const [page, setPage] = useState(0);
  const [creating, setCreating] = useState(false);
  const board = view === "board";
  const list = useLoad<Row[]>(() => {
    let x = sb().from("courses").select("*, projects(project_code,project_name), programs(name,program_code)", { count: "exact" }).is("deleted_at", null);
    if (linked === "ops") x = x.not("project_id", "is", null);
    if (linked === "field") x = x.is("project_id", null);
    if (status === "open") x = x.in("lifecycle_status", OPEN);
    else if (status === "no_decision") x = x.in("lifecycle_status", ["readiness_review", "ready"]);
    else if (status) x = x.eq("lifecycle_status", status);
    const today = todayRiyadh();
    if (period === "upcoming") x = x.gte("start_date", today);
    if (period === "past") x = x.lt("start_date", today);
    if (period === "next30") { const d = new Date(today); d.setDate(d.getDate() + 30); x = x.gte("start_date", today).lte("start_date", d.toISOString().slice(0, 10)); }
    if (q.trim()) x = x.or(`name.ilike.${likeQ(q)},course_code.ilike.${likeQ(q)},cohort_name.ilike.${likeQ(q)}`);
    x = x.order("start_date", { ascending: period !== "past" });
    return board ? x.limit(300) : x.range(...range(page));
  }, [q, status, period, linked, page, board]);
  return (
    <div className="space-y-4">
      <Crumbs items={[{ label: "التشغيل", href: "/ops" }, { label: "الكورسات" }]} />
      <PageHeader title="البرامج والكورسات" subtitle="كل كورس أو دفعة يتبع برنامجًا داخل مشروع"
        actions={<div className="flex gap-2">
          <div className="flex rounded-xl border border-sand p-0.5">
            <button className={`btn-sm rounded-lg ${!board ? "bg-navy text-white" : ""}`} onClick={() => setView("list")} aria-label="قائمة"><List className="h-4 w-4" /></button>
            <button className={`btn-sm rounded-lg ${board ? "bg-navy text-white" : ""}`} onClick={() => setView("board")} aria-label="لوحة"><LayoutGrid className="h-4 w-4" /></button>
          </div>
          {ops.can("courses.manage") && <button className="btn-primary btn-sm" onClick={() => setCreating(true)}><Plus className="h-4 w-4" /> كورس</button>}
        </div>} />
      <div className="card grid gap-2 p-3 sm:grid-cols-4">
        <SearchBox value={q} onChange={(v) => { setQ(v); setPage(0); }} placeholder="بحث بالاسم أو الكود أو الدفعة" />
        <select className="input" value={status} onChange={(e) => { setStatus(e.target.value); setPage(0); }} aria-label="المرحلة">
          <option value="">كل المراحل</option><option value="open">النشطة</option><option value="no_decision">بانتظار قرار GO</option>
          {(Object.keys(COURSE_STATUS) as CourseLifecycle[]).map((k) => <option key={k} value={k}>{COURSE_STATUS[k].label}</option>)}
        </select>
        <select className="input" value={period} onChange={(e) => { setPeriod(e.target.value); setPage(0); }} aria-label="الفترة">
          <option value="">كل التواريخ</option><option value="upcoming">القادمة</option><option value="next30">خلال 30 يومًا</option><option value="past">السابقة</option>
        </select>
        <select className="input" value={linked} onChange={(e) => { setLinked(e.target.value); setPage(0); }} aria-label="الربط">
          <option value="ops">المرتبطة بمشاريع</option><option value="field">كورسات الميدان غير المرتبطة</option><option value="">الكل</option>
        </select>
      </div>
      {list.loading && !list.data ? <Spinner /> : !list.data?.length ? <Empty title="لا توجد كورسات مطابقة" hint="أنشئ الكورس من صفحة البرنامج أو من زر «كورس»." /> : board ? (
        <div className="flex gap-3 overflow-x-auto pb-2">
          {(Object.keys(COURSE_STATUS) as CourseLifecycle[]).filter((k) => !status || status === k || (status === "open" && OPEN.includes(k)) || (status === "no_decision" && ["readiness_review", "ready"].includes(k)) || status === "").map((k) => {
            const items = list.data!.filter((c) => c.lifecycle_status === k);
            return (
              <div key={k} className="w-60 shrink-0 rounded-2xl bg-sand-light/60 p-2">
                <div className="mb-2 flex items-center justify-between px-1 text-xs font-bold"><Pill map={COURSE_STATUS} value={k} /><span className="text-muted">{items.length}</span></div>
                <div className="space-y-2">
                  {items.map((c) => (
                    <Link key={c.id} href={`/ops/course?id=${c.id}`} className="block rounded-xl bg-white p-2 text-xs shadow-sm hover:shadow">
                      <div className="font-semibold text-ink">{c.name}</div>
                      <div className="text-muted">{c.projects?.project_code ?? "غير مرتبط"} · {fmtD(c.start_date)}</div>
                      <div className="mt-1 h-1.5 rounded bg-sand"><div className="h-1.5 rounded bg-forest" style={{ width: `${c.readiness_percentage}%` }} /></div>
                    </Link>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[820px] text-sm">
            <thead className="bg-sand/60 text-xs text-ink/70"><tr><th className="p-3 text-start">الكورس</th><th className="p-3 text-start">المشروع / البرنامج</th><th className="p-3">البداية</th><th className="p-3">الأيام</th><th className="p-3">المشاركون</th><th className="p-3">الجاهزية</th><th className="p-3">المرحلة</th><th className="p-3">قرار GO</th></tr></thead>
            <tbody className="divide-y divide-sand">
              {list.data.map((c) => (
                <tr key={c.id} className="cursor-pointer hover:bg-sand-light/50" onClick={() => router.push(`/ops/course?id=${c.id}`)}>
                  <td className="p-3"><Link href={`/ops/course?id=${c.id}`} className="font-semibold hover:underline">{c.name}</Link><div className="text-[11px] text-muted"><span dir="ltr">{c.course_code}</span>{c.cohort_name ? ` · دفعة ${c.cohort_name}` : ""}</div></td>
                  <td className="p-3 text-xs">{c.projects ? <>{c.projects.project_name}<div className="text-muted">{c.programs?.name}</div></> : <span className="text-muted">غير مرتبط بمشروع</span>}</td>
                  <td className="p-3 text-center text-xs">{fmtD(c.start_date)}</td>
                  <td className="p-3 text-center">{c.days}</td>
                  <td className="p-3 text-center">{c.planned_participants ?? "—"}</td>
                  <td className="p-3 text-center text-xs">{c.readiness_percentage}%</td>
                  <td className="p-3 text-center"><Pill map={COURSE_STATUS} value={c.lifecycle_status} /></td>
                  <td className="p-3 text-center text-xs">{c.go_no_go_decision === "go" ? "GO" : c.go_no_go_decision === "no_go" ? "NO-GO" : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pager page={page} count={list.count} onPage={setPage} />
        </div>
      )}
      {creating && <CourseForm value={{ days: 3, teams_count: 1 }} onClose={() => setCreating(false)} onSaved={(id) => router.push(`/ops/course?id=${id}`)} />}
    </div>
  );
}
