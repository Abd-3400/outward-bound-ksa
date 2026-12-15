"use client";
import { Attachments } from "@/components/ops/Attachments";
import { useEffect, useState } from "react";
import Link from "next/link";
import { ExternalLink, Wand2 } from "lucide-react";
import { sb } from "@/lib/supabase";
import { useQueryParam } from "@/lib/hooks";
import { useLoad, useOps } from "@/lib/ops/data";
import type { CourseLifecycle, OpsCourse } from "@/lib/ops/types";
import { COURSE_NEXT, COURSE_STATUS } from "@/lib/ops/labels";
import { PageHeader, useToast } from "@/components/ui";
import { Spinner } from "@/components/brand";
import { Confirm, Crumbs, Empty, Kpi, Pill, Progress, Tabs, fmtD } from "@/components/ops/ui";
import { CourseForm } from "@/components/ops/forms";
import { TaskTable } from "@/components/ops/TaskTable";
import { ActivityLog } from "@/components/ops/ActivityLog";
import { Readiness } from "@/components/ops/course/Readiness";
import { GoDecision } from "@/components/ops/course/GoDecision";
import { Participants } from "@/components/ops/course/Participants";
import { Instructors } from "@/components/ops/course/Instructors";
import { Logistics } from "@/components/ops/course/Logistics";
import { Equipment } from "@/components/ops/course/Equipment";
import { Safety } from "@/components/ops/course/Safety";
import { Report } from "@/components/ops/course/Report";
import { Weather } from "@/components/ops/course/Weather";

type C = OpsCourse & { projects: { id: string; project_code: string; project_name: string } | null; programs: { id: string; name: string; program_code: string } | null; sites: { name: string } | null };

/** Manual moves around the GO decision. GO / NO-GO themselves are recorded in the decision tab; the database enforces every gate. */
const AFTER_GO: Partial<Record<CourseLifecycle, CourseLifecycle[]>> = { go: ["in_progress", "cancelled"], in_progress: ["completed"], completed: ["closed"], cancelled: ["closed"], no_go: ["preparation", "cancelled"], readiness_review: ["ready", "preparation", "cancelled"], ready: ["readiness_review", "cancelled"] };
type Tab = "overview" | "readiness" | "decision" | "participants" | "instructors" | "logistics" | "equipment" | "safety" | "weather" | "report" | "tasks" | "files" | "activity";

export default function CoursePage() {
  const id = useQueryParam("id");
  const ops = useOps();
  const toast = useToast();
  const tabParam = useQueryParam("tab") as Tab | null;
  const [tab, setTab] = useState<Tab>(tabParam ?? "overview");
  useEffect(() => { if (tabParam) setTab(tabParam); }, [tabParam]);
  const [editing, setEditing] = useState(false);
  const [tset, setTset] = useState("standard");
  const sets = useLoad<{ template_set: string }[]>(() => sb().from("task_templates").select("template_set").eq("applies_to", "course").eq("active", true).limit(2000), []);
  const c = useLoad<C>(() => sb().from("courses").select("*, projects(id,project_code,project_name), programs(id,name,program_code), sites(name)").eq("id", id!).single(), [id]);
  const prog = useLoad<number>(() => sb().rpc("course_progress", { c: id! }), [id]);
  const stats = useLoad<{ status: string; is_overdue: boolean; is_safety_critical: boolean }[]>(() => sb().from("tasks_v").select("status,is_overdue,is_safety_critical").eq("course_id", id!).limit(1000), [id]);
  if (!id) return null;
  if (c.error) return <Empty title="الكورس غير متاح" />;
  if (!c.data) return <Spinner />;
  const x = c.data;
  const reload = () => { void c.reload(); void prog.reload(); void stats.reload(); };
  const t = stats.data ?? [];
  const open = t.filter((r) => !["completed", "cancelled"].includes(r.status));
  const moves = [...(COURSE_NEXT[x.lifecycle_status] ?? []), ...(AFTER_GO[x.lifecycle_status] ?? [])].filter((v, i, a) => a.indexOf(v) === i);
  const move = async (to: CourseLifecycle) => {
    const { error } = await sb().from("courses").update({ lifecycle_status: to }).eq("id", x.id);
    if (error) return toast(error.message, "err");
    toast(`انتقل الكورس إلى «${COURSE_STATUS[to].label}» ✓`); reload();
  };
  const gen = async () => {
    const { data, error } = await sb().rpc("generate_tasks", { p_course: x.id, p_template_set: tset });
    if (error) return toast(error.message, "err");
    toast(data ? `أُنشئت ${data} مهمة من القالب القياسي ✓` : "كل مهام القالب موجودة مسبقًا"); reload();
  };
  return (
    <div className="space-y-4">
      <Crumbs items={[{ label: "التشغيل", href: "/ops" }, ...(x.projects ? [{ label: x.projects.project_code, href: `/ops/project?id=${x.projects.id}` }] : []), ...(x.programs ? [{ label: x.programs.program_code, href: `/ops/program?id=${x.programs.id}` }] : []), { label: x.course_code }]} />
      <PageHeader title={x.name} subtitle={`${x.course_code}${x.cohort_name ? ` · دفعة ${x.cohort_name}` : ""}${x.programs ? ` · ${x.programs.name}` : ""}`}
        actions={<div className="flex flex-wrap gap-2">
          {ops.can("courses.manage") && <button className="btn-ghost btn-sm" onClick={() => setEditing(true)}>{x.program_id ? "تعديل" : "ربط ببرنامج وتعديل"}</button>}
          {ops.can("tasks.create") && x.project_id && new Set((sets.data ?? []).map((r) => r.template_set)).size > 1 && (
            <select className="input h-9 w-auto text-xs" value={tset} onChange={(e) => setTset(e.target.value)} aria-label="مجموعة القوالب">{[...new Set((sets.data ?? []).map((r) => r.template_set))].sort().map((k) => <option key={k} value={k}>{k}</option>)}</select>
          )}
          {ops.can("tasks.create") && x.project_id && <Confirm label="توليد المهام" message="يُنشئ مهام الكورس القياسية لكل الأقسام بتواريخ نسبية لتاريخ البداية، دون تكرار ما أُنشئ." onConfirm={gen} className="btn-primary btn-sm"><Wand2 className="h-4 w-4" /> توليد مهام الكورس</Confirm>}
          <Link href={`/course?id=${x.id}`} className="btn-ghost btn-sm"><ExternalLink className="h-4 w-4" /> صفحة الميدان</Link>
        </div>} />
      <div className="flex flex-wrap items-center gap-2">
        <Pill map={COURSE_STATUS} value={x.lifecycle_status} />
        {ops.can("courses.manage") && moves.map((m) => (
          <Confirm key={m} label={`← ${COURSE_STATUS[m].label}`} message={`نقل الكورس إلى مرحلة «${COURSE_STATUS[m].label}»؟`} onConfirm={() => move(m)} className={m === "cancelled" ? "btn-ghost btn-sm text-danger" : "btn-ghost btn-sm"} />
        ))}
        {["readiness_review", "ready", "preparation", "no_go"].includes(x.lifecycle_status) && ops.can("readiness.decide") && <button className="btn-ghost btn-sm" onClick={() => setTab("decision")}>قرار GO/NO-GO ←</button>}
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ key: "overview", label: "نظرة عامة" }, { key: "readiness", label: `الجاهزية ${x.readiness_percentage}%` }, { key: "decision", label: "قرار GO/NO-GO" },
        { key: "participants", label: "المشاركون" }, { key: "instructors", label: "المدربون" }, { key: "logistics", label: "الموقع واللوجستيات" }, { key: "equipment", label: "المعدات" }, { key: "safety", label: "السلامة" }, { key: "weather", label: "الطقس" }, { key: "report", label: "تقرير ما بعد الكورس" }, { key: "tasks", label: "المهام", count: open.length }, { key: "files", label: "المرفقات" }, { key: "activity", label: "سجل النشاط" }]} />
      {tab === "overview" && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Kpi label="المهام" value={t.length} />
            <Kpi label="مفتوحة" value={open.length} />
            <Kpi label="متأخرة" value={t.filter((r) => r.is_overdue).length} tone={t.some((r) => r.is_overdue) ? "danger" : "forest"} />
            <Kpi label="سلامة حرجة مفتوحة" value={open.filter((r) => r.is_safety_critical).length} tone={open.some((r) => r.is_safety_critical) ? "warn" : "forest"} />
          </div>
          <div className="card p-4"><div className="mb-2 flex justify-between text-sm"><b>تقدم المهام</b><span className="text-xs text-muted">موزون حسب أوزان المهام</span></div><Progress value={Number(prog.data ?? 0)} /></div>
          {!x.project_id && <div className="card border-desert/40 bg-desert/5 p-3 text-sm">هذا كورس ميداني غير مرتبط بمشروع. اربطه ببرنامج لتوليد مهامه ومتابعته.</div>}
          <div className="card grid gap-3 p-4 text-sm sm:grid-cols-3">
            <I k="البداية" v={fmtD(x.start_date)} /><I k="عدد الأيام" v={String(x.days)} /><I k="الموقع" v={x.sites?.name ?? "يحدد لاحقًا"} />
            <I k="المشاركون المخطط" v={x.planned_participants?.toString()} /><I k="عدد الفرق" v={String(x.teams_count)} /><I k="نوع الكورس" v={x.course_type} />
            <I k="مسمى المنسق" v={x.course_coordinator_role_id ? ops.title(x.course_coordinator_role_id) : null} /><I k="المنسق" v={x.coordinator_id ? ops.person(x.coordinator_id) : null} /><I k="المدرب الرئيسي" v={x.trainer_id ? ops.person(x.trainer_id) : null} />
            <I k="الجاهزية" v={`${x.readiness_percentage}%`} /><I k="قرار GO" v={x.go_no_go_decision === "pending" ? "لم يُتخذ" : x.go_no_go_decision.toUpperCase().replace("_", "-")} /><I k="الوزن" v={String(x.weight)} />
            {x.notes && <div className="sm:col-span-3"><I k="ملاحظات" v={x.notes} /></div>}
          </div>
        </div>
      )}
      {tab === "readiness" && <Readiness courseId={x.id} onChange={() => void c.reload()} />}
      {tab === "decision" && <GoDecision course={x} onDone={reload} />}
      {tab === "participants" && <Participants course={x} />}
      {tab === "instructors" && <Instructors course={x} />}
      {tab === "logistics" && <Logistics course={x} />}
      {tab === "equipment" && <Equipment course={x} />}
      {tab === "safety" && <Safety courseId={x.id} />}
      {tab === "weather" && <Weather course={x} />}
      {tab === "report" && <Report course={x} />}
      {tab === "tasks" && <TaskTable scope={{ project_id: x.project_id ?? undefined, program_id: x.program_id ?? undefined, course_id: x.id }} showContext={false} allowCreate={!!x.project_id} />}
      {tab === "files" && <Attachments entity="course" id={x.id} />}
      {tab === "activity" && <ActivityLog courseId={x.id} />}
      {editing && <CourseForm value={x} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); reload(); }} />}
    </div>
  );
}
function I({ k, v }: { k: string; v: string | null | undefined }) {
  return <div><div className="text-xs text-muted">{k}</div><div className="whitespace-pre-wrap">{v || "—"}</div></div>;
}
