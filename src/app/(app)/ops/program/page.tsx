"use client";
import { useState } from "react";
import Link from "next/link";
import { Plus, Wand2 } from "lucide-react";
import { sb } from "@/lib/supabase";
import { useQueryParam } from "@/lib/hooks";
import { useLoad, useOps } from "@/lib/ops/data";
import type { OpsCourse, Program } from "@/lib/ops/types";
import { COURSE_STATUS, PROGRAM_STATUS } from "@/lib/ops/labels";
import { PageHeader, useToast } from "@/components/ui";
import { Spinner } from "@/components/brand";
import { Confirm, Crumbs, Empty, Pill, Tabs, fmtD } from "@/components/ops/ui";
import { CourseForm, ProgramForm } from "@/components/ops/forms";
import { TaskTable } from "@/components/ops/TaskTable";

type P = Program & { projects: { id: string; project_code: string; project_name: string } | null };

export default function ProgramPage() {
  const id = useQueryParam("id");
  const ops = useOps();
  const toast = useToast();
  const [tab, setTab] = useState<"courses" | "tasks" | "info">("courses");
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(false);
  const g = useLoad<P>(() => sb().from("programs").select("*, projects(id,project_code,project_name)").eq("id", id!).single(), [id]);
  const cs = useLoad<OpsCourse[]>(() => sb().from("courses").select("*").eq("program_id", id!).is("deleted_at", null).order("start_date"), [id]);
  if (!id) return null;
  if (g.error) return <Empty title="البرنامج غير متاح" hint="قد لا تملك صلاحية عرضه." />;
  if (!g.data) return <Spinner />;
  const x = g.data;
  const reload = () => { void g.reload(); void cs.reload(); };
  const gen = async () => {
    const { data, error } = await sb().rpc("generate_tasks", { p_program: x.id });
    if (error) return toast(error.message, "err");
    toast(data ? `أُنشئت ${data} مهمة ✓` : "لا توجد قوالب جديدة على مستوى البرنامج"); reload();
  };
  return (
    <div className="space-y-4">
      <Crumbs items={[{ label: "التشغيل", href: "/ops" }, { label: "المشاريع", href: "/ops/projects" }, ...(x.projects ? [{ label: x.projects.project_code, href: `/ops/project?id=${x.projects.id}` }] : []), { label: x.program_code }]} />
      <PageHeader title={x.name} subtitle={`${x.program_code}${x.projects ? ` · ${x.projects.project_name}` : ""}`}
        actions={<div className="flex flex-wrap gap-2">
          {ops.can("programs.manage") && <button className="btn-ghost btn-sm" onClick={() => setEditing(true)}>تعديل</button>}
          {ops.can("tasks.create") && <Confirm label="مهام البرنامج" message="توليد مهام مستوى البرنامج من القالب القياسي (دون تكرار)." onConfirm={gen}><Wand2 className="h-4 w-4" /> مهام البرنامج</Confirm>}
          {ops.can("courses.manage") && <button className="btn-primary btn-sm" onClick={() => setAdding(true)}><Plus className="h-4 w-4" /> كورس / دفعة</button>}
        </div>} />
      <div className="flex flex-wrap items-center gap-2"><Pill map={PROGRAM_STATUS} value={x.status} /><span className="text-xs text-muted">{fmtD(x.start_date)} – {fmtD(x.end_date)} · وزن {x.weight}</span></div>
      <Tabs value={tab} onChange={setTab} tabs={[{ key: "courses", label: "الكورسات", count: cs.data?.length }, { key: "tasks", label: "المهام" }, { key: "info", label: "التفاصيل" }]} />
      {tab === "courses" && (!cs.data ? <Spinner /> : !cs.data.length ? <Empty title="لا توجد كورسات" hint="أضف الكورسات أو الدفعات التابعة لهذا البرنامج." /> : (
        <div className="card divide-y divide-sand">
          {cs.data.map((c) => (
            <Link key={c.id} href={`/ops/course?id=${c.id}`} className="flex flex-wrap items-center gap-2 p-3 text-sm hover:bg-sand-light/50">
              <b>{c.name}</b>{c.cohort_name && <span className="text-xs text-muted">دفعة {c.cohort_name}</span>}<span className="text-xs text-muted" dir="ltr">{c.course_code}</span>
              <span className="text-xs text-muted">{fmtD(c.start_date)} · {c.days} أيام{c.planned_participants ? ` · ${c.planned_participants} مشارك` : ""}</span>
              <span className="ms-auto"><Pill map={COURSE_STATUS} value={c.lifecycle_status} /></span>
            </Link>
          ))}
        </div>
      ))}
      {tab === "tasks" && <TaskTable scope={{ project_id: x.project_id, program_id: x.id }} />}
      {tab === "info" && (
        <div className="card grid gap-3 p-4 text-sm sm:grid-cols-2">
          <I k="الفئة المستهدفة" v={x.target_group} /><I k="المشاركون المخطط" v={x.planned_participants?.toString()} />
          <I k="مسمى المالك" v={x.program_owner_role_id ? ops.title(x.program_owner_role_id) : null} /><I k="المالك" v={x.program_owner_user_id ? ops.person(x.program_owner_user_id) : null} />
          <div className="sm:col-span-2"><I k="الأهداف" v={x.objectives} /></div>
          <div className="sm:col-span-2"><I k="مخرجات التعلم" v={x.learning_outcomes} /></div>
          <div className="sm:col-span-2"><I k="الوصف" v={x.description} /></div>
        </div>
      )}
      {editing && <ProgramForm value={x} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); reload(); }} />}
      {adding && <CourseForm value={{ program_id: x.id, days: 3, teams_count: 1 }} onClose={() => setAdding(false)} onSaved={() => { setAdding(false); reload(); }} />}
    </div>
  );
}
function I({ k, v }: { k: string; v: string | null | undefined }) {
  return <div><div className="text-xs text-muted">{k}</div><div className="whitespace-pre-wrap">{v || "—"}</div></div>;
}
