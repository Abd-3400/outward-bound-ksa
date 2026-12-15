"use client";
import { Attachments } from "@/components/ops/Attachments";
import { useState } from "react";
import Link from "next/link";
import { Plus, Wand2 } from "lucide-react";
import { sb } from "@/lib/supabase";
import { useQueryParam } from "@/lib/hooks";
import { useLoad, useOps } from "@/lib/ops/data";
import type { OpsCourse, Program, ProjectV } from "@/lib/ops/types";
import { COURSE_STATUS, PRIORITY, PROGRAM_STATUS, PROJECT_STATUS, RISK } from "@/lib/ops/labels";
import { PageHeader, useToast } from "@/components/ui";
import { Spinner } from "@/components/brand";
import { Confirm, Crumbs, Empty, Kpi, Pill, Progress, Tabs, fmtD } from "@/components/ops/ui";
import { CourseForm, ProgramForm, ProjectForm } from "@/components/ops/forms";
import { TaskTable } from "@/components/ops/TaskTable";
import { SubList } from "@/components/ops/SubList";
import { ActivityLog } from "@/components/ops/ActivityLog";
import { isRequester } from "@/lib/nav";
import { ChangeRequests, DecisionsPanel, IssuesPanel } from "@/components/ops/internal";
import { Registry } from "@/components/ops/Registry";
import { RISK_COLS, RISK_FIELDS } from "@/components/ops/defs4";
import { RISK_STATUS } from "@/lib/ops/labels";

type Tab = "overview" | "structure" | "tasks" | "milestones" | "deliverables" | "requirements" | "risks" | "issues" | "files" | "activity";

export default function ProjectPage() {
  const id = useQueryParam("id");
  const ops = useOps();
  const toast = useToast();
  const [tab, setTab] = useState<Tab>("overview");
  const [editing, setEditing] = useState(false);
  const requester = isRequester(ops.perms);
  const [progForm, setProgForm] = useState<Partial<Program> | null>(null);
  const [courseForm, setCourseForm] = useState<{ program_id: string } | null>(null);
  const p = useLoad<ProjectV>(() => sb().from("projects_v").select("*").eq("id", id!).single(), [id]);
  const progs = useLoad<Program[]>(() => sb().from("programs").select("*").eq("project_id", id!).is("deleted_at", null).order("created_at"), [id]);
  const courses = useLoad<OpsCourse[]>(() => sb().from("courses").select("*").eq("project_id", id!).is("deleted_at", null).order("start_date"), [id]);
  if (!id) return null;
  if (p.error) return <Empty title="طلب التشغيل غير متاح" hint="قد لا تملك صلاحية عرضه." />;
  if (!p.data) return <Spinner />;
  const x = p.data;
  const reload = () => { void p.reload(); void progs.reload(); void courses.reload(); };
  const genProject = async () => {
    const { data, error } = await sb().rpc("generate_tasks", { p_project: x.id });
    if (error) return toast(error.message, "err");
    toast(data ? `أُنشئت ${data} مهمة على مستوى المشروع ✓` : "مهام القالب موجودة مسبقًا");
    reload();
  };
  const setStatus = async (status: string) => {
    const { error } = await sb().from("projects").update({ status }).eq("id", x.id);
    if (error) return toast(error.message, "err");
    toast("تم تحديث الحالة ✓"); reload();
  };

  return (
    <div className="space-y-4">
      <Crumbs items={[{ label: "التشغيل", href: "/ops" }, { label: "طلبات التشغيل", href: "/ops/projects" }, { label: x.project_code }]} />
      <PageHeader title={x.project_name} subtitle={`طلب تشغيل ${x.project_code}${x.client_name ? ` · ${x.client_name}` : ""}`}
        actions={<div className="flex flex-wrap gap-2">
          {ops.can("projects.edit") && <button className="btn-ghost btn-sm" onClick={() => setEditing(true)}>تعديل</button>}
          {ops.can("tasks.create") && <Confirm label="توليد مهام المشروع" message="سيُنشئ مهام إدارة المشروع من القالب القياسي (دون تكرار ما أُنشئ سابقًا)." onConfirm={genProject} className="btn-ghost btn-sm"><Wand2 className="h-4 w-4" /> مهام المشروع</Confirm>}
          {ops.can("projects.approve") && x.status !== "completed" && <Confirm label="إغلاق الطلب" message="يُغلق الطلب فقط إذا أُغلقت كل الكورسات واكتملت المهام واعتُمدت المخرجات." onConfirm={() => setStatus("completed")} className="btn-primary btn-sm">إغلاق الطلب</Confirm>}
        </div>} />
      <div className="flex flex-wrap gap-2"><Pill map={PROJECT_STATUS} value={x.status} /><Pill map={PRIORITY} value={x.priority} /><span className="text-xs text-muted">المخاطر:</span><Pill map={RISK} value={x.risk_level} /></div>
      <Tabs value={tab} onChange={setTab} tabs={(requester
        ? [{ key: "overview", label: "الطلب" }, { key: "structure", label: "التنفيذ", count: courses.data?.length ?? 0 }, { key: "files", label: "المرفقات" }]
        : [
          { key: "overview", label: "الطلب" }, { key: "structure", label: "البرامج والكورسات", count: (progs.data?.length ?? 0) + (courses.data?.length ?? 0) },
          { key: "tasks", label: "المهام", count: x.open_tasks }, { key: "milestones", label: "المراحل" }, { key: "deliverables", label: "المخرجات" },
          { key: "requirements", label: "متطلبات الجهة" }, { key: "risks", label: "المخاطر" }, { key: "issues", label: "العوائق والتغييرات" }, { key: "files", label: "المرفقات" }, { key: "activity", label: "سجل النشاط" },
        ]) as { key: Tab; label: string; count?: number }[]} />

      {tab === "overview" && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Kpi label="المشاركون المطلوبون" value={x.planned_participants ?? "—"} />
            <Kpi label="الدفعات: مطلوبة / مخططة" value={`${x.planned_cohorts ?? "—"} / ${x.courses_count}`} tone={x.planned_cohorts && x.courses_count < x.planned_cohorts ? "warn" : "navy"} />
            <Kpi label="المهام المفتوحة" value={x.open_tasks} />
            <Kpi label="المهام المتأخرة" value={x.overdue_tasks} tone={x.overdue_tasks ? "danger" : "forest"} />
          </div>
          <div className="card p-4">
            <div className="mb-2 flex items-center justify-between text-sm"><b>التقدم</b><span className="text-xs text-muted">{x.progress_method === "manual" ? "يدوي" : "موزون: Σ(وزن × تقدم) ÷ Σ الأوزان للمهام غير الملغاة"}</span></div>
            <Progress value={x.progress} />
          </div>
          <div className="card grid gap-3 p-4 text-sm sm:grid-cols-2">
            <Info k="الجهة الطالبة" v={x.client_name} /><Info k="نوع البرنامج" v={x.program_type} />
            <Info k="عدد المشاركين" v={x.planned_participants != null ? String(x.planned_participants) : null} /><Info k="عدد الدفعات" v={x.planned_cohorts != null ? String(x.planned_cohorts) : null} />
            <Info k="من تاريخ" v={fmtD(x.start_date)} /><Info k="إلى تاريخ" v={fmtD(x.end_date)} />
            <Info k="المدينة المفضلة" v={x.preferred_city} /><Info k="آخر تحديث" v={fmtD(x.updated_at)} />
            <Info k="المسمى المسؤول" v={x.project_manager_role_name} /><Info k="المسؤول" v={x.project_manager_name ?? "يحدد لاحقًا"} />
            {x.scope && <div className="sm:col-span-2"><Info k="نطاق العمل" v={x.scope} /></div>}
            {x.description && <div className="sm:col-span-2"><Info k="الوصف" v={x.description} /></div>}
            {x.notes && <div className="sm:col-span-2"><Info k="ملاحظات" v={x.notes} /></div>}
          </div>
        </div>
      )}

      {tab === "structure" && (
        <div className="space-y-3">
          {ops.can("programs.manage") && <div className="flex justify-end"><button className="btn-primary btn-sm" onClick={() => setProgForm({})}><Plus className="h-4 w-4" /> برنامج</button></div>}
          {!progs.data?.length ? <Empty title="لا توجد برامج بعد" hint="المشروع قد يضم برنامجًا أو أكثر، وكل برنامج يضم كورسات أو دفعات." /> : progs.data.map((g) => {
            const cs = (courses.data ?? []).filter((c) => c.program_id === g.id);
            return (
              <div key={g.id} className="card p-4">
                <div className="flex flex-wrap items-center gap-2">
                  <Link href={`/ops/program?id=${g.id}`} className="font-bold text-navy hover:underline">{g.name}</Link>
                  <span className="text-xs text-muted" dir="ltr">{g.program_code}</span><Pill map={PROGRAM_STATUS} value={g.status} />
                  <span className="text-xs text-muted">{fmtD(g.start_date)} – {fmtD(g.end_date)}</span>
                  {ops.can("courses.manage") && <button className="btn-ghost btn-sm ms-auto" onClick={() => setCourseForm({ program_id: g.id })}><Plus className="h-4 w-4" /> كورس</button>}
                </div>
                {cs.length ? (
                  <div className="mt-2 divide-y divide-sand">
                    {cs.map((c) => (
                      <Link key={c.id} href={`/ops/course?id=${c.id}`} className="flex flex-wrap items-center gap-2 py-2 text-sm hover:bg-sand-light/50">
                        <span className="font-semibold">{c.name}</span>{c.cohort_name && <span className="text-xs text-muted">دفعة {c.cohort_name}</span>}
                        <span className="text-xs text-muted" dir="ltr">{c.course_code}</span><span className="text-xs text-muted">{fmtD(c.start_date)} · {c.days} أيام</span>
                        <span className="ms-auto"><Pill map={COURSE_STATUS} value={c.lifecycle_status} /></span>
                      </Link>
                    ))}
                  </div>
                ) : <p className="mt-2 text-xs text-muted">لا توجد كورسات في هذا البرنامج بعد.</p>}
              </div>
            );
          })}
        </div>
      )}

      {tab === "tasks" && <TaskTable scope={{ project_id: x.id }} initial={{ status: "open" }} />}
      {tab === "milestones" && <SubList kind="milestones" projectId={x.id} canEdit={ops.can("projects.edit")} />}
      {tab === "deliverables" && <SubList kind="deliverables" projectId={x.id} canEdit={ops.can("projects.edit")} canApprove={ops.can("projects.approve")} />}
      {tab === "requirements" && <SubList kind="requirements" projectId={x.id} canEdit={ops.can("projects.edit")} />}
      {tab === "issues" && <div className="space-y-6"><IssuesPanel title="سجل العوائق" scope={{ project_id: x.id }} /><ChangeRequests projectId={x.id} /><DecisionsPanel title="القرارات" rel={{ type: "project", id: x.id }} /></div>}
      {tab === "risks" && <Registry table="risk_assessments" view="risk_register_v" scope={{ project_id: x.id }} fields={RISK_FIELDS} columns={RISK_COLS} order={[{ col: "risk_score", asc: false }]}
        statusKey="status" statusMap={RISK_STATUS} defaults={{ status: "draft", likelihood: "3", severity: "3" }} canCreate={ops.can("safety.manage")} canEdit={ops.can("safety.manage")} addLabel="تقييم خطر" empty="لا توجد مخاطر مسجلة لهذا المشروع" />}
      {tab === "files" && <Attachments entity="project" id={x.id} />}
      {tab === "activity" && <ActivityLog projectId={x.id} />}

      {editing && <ProjectForm value={x} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); reload(); }} />}
      {progForm && <ProgramForm value={{ ...progForm, project_id: x.id }} onClose={() => setProgForm(null)} onSaved={() => { setProgForm(null); reload(); }} />}
      {courseForm && <CourseForm value={{ program_id: courseForm.program_id, days: 3, teams_count: 1 }} onClose={() => setCourseForm(null)} onSaved={() => { setCourseForm(null); reload(); }} />}
    </div>
  );
}

function Info({ k, v }: { k: string; v: string | null | undefined }) {
  return <div><div className="text-xs text-muted">{k}</div><div className="whitespace-pre-wrap">{v || "—"}</div></div>;
}
