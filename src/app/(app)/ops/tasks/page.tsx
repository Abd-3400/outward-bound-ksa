"use client";
import { useState } from "react";
import { sb } from "@/lib/supabase";
import { useQueryParam } from "@/lib/hooks";
import { useLoad } from "@/lib/ops/data";
import { PageHeader } from "@/components/ui";
import { Crumbs, Pick } from "@/components/ops/ui";
import { TaskTable, type TaskFilters } from "@/components/ops/TaskTable";

/** Task Center: every task the user may see, across projects, courses and internal work. */
export default function TasksPage() {
  const preset = useQueryParam("f");
  const dept = useQueryParam("department");
  const [project, setProject] = useState<string | null>(useQueryParam("project"));
  const [course, setCourse] = useState<string | null>(null);
  const projects = useLoad<{ id: string; project_code: string; project_name: string }[]>(() => sb().from("projects").select("id,project_code,project_name").is("deleted_at", null).not("status", "in", "(completed,cancelled)").order("created_at", { ascending: false }).limit(200), []);
  const courses = useLoad<{ id: string; course_code: string; name: string }[]>(() => project
    ? sb().from("courses").select("id,course_code,name").eq("project_id", project).is("deleted_at", null).order("start_date")
    : Promise.resolve({ data: [], error: null }), [project]);
  const initial: Partial<TaskFilters> = {
    ...(preset === "overdue" ? { overdue: true } : {}), ...(preset === "blocked" ? { status: "blocked" } : {}),
    ...(preset === "mine" ? { mine: true } : {}), ...(preset === "mydept" ? { myDept: true } : {}),
    ...(preset === "unassigned" ? { assignee: "none" } : {}), ...(dept ? { department: dept } : {}),
  };
  return (
    <div className="space-y-4">
      <Crumbs items={[{ label: "التشغيل", href: "/ops" }, { label: "مركز المهام" }]} />
      <PageHeader title="مركز المهام" subtitle="مهام التنفيذ والتطوير الداخلي في مكان واحد — قائمة، لوحة، تقويم" />
      <div className="card grid gap-2 p-3 sm:grid-cols-2">
        <Pick value={project} onChange={(v) => { setProject(v); setCourse(null); }} options={(projects.data ?? []).map((p) => ({ id: p.id, label: `${p.project_code} · ${p.project_name}` }))} empty="كل المشاريع" />
        <Pick value={course} onChange={setCourse} options={(courses.data ?? []).map((c) => ({ id: c.id, label: `${c.course_code} · ${c.name}` }))} empty={project ? "كل كورسات المشروع" : "اختر مشروعًا لتصفية الكورس"} />
      </div>
      <TaskTable key={preset ?? "all"} scope={{ ...(project ? { project_id: project } : {}), ...(course ? { course_id: course } : {}) }} initial={initial} />
    </div>
  );
}
