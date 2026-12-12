"use client";
import Link from "next/link";
import { sb } from "@/lib/supabase";
import { useAuth } from "@/lib/auth";
import { useLoad, useOps } from "@/lib/ops/data";
import type { CourseLifecycle, ProjectStatus, TaskHistory, TaskStatus } from "@/lib/ops/types";
import { COURSE_STATUS, HISTORY_FIELDS, PROJECT_STATUS, TASK_STATUS, todayRiyadh } from "@/lib/ops/labels";
import { PageHeader } from "@/components/ui";
import { Spinner } from "@/components/brand";
import { Empty, Kpi, Pill, fmtD, fmtDT } from "@/components/ops/ui";

type Course = { id: string; name: string; course_code: string; start_date: string; days: number; lifecycle_status: CourseLifecycle; go_no_go_decision: string; readiness_percentage: number; projects: { project_code: string } | null };
type DeptStat = { department_id: string | null; open_count: number; overdue_count: number; blocked_count: number; completed_count: number };
const addDays = (d: string, n: number) => { const x = new Date(d + "T00:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

export default function OpsDashboard() {
  const ops = useOps();
  const { profile } = useAuth();
  const me = profile?.id ?? "";
  const today = todayRiyadh();
  const projects = useLoad<{ status: ProjectStatus }[]>(() => sb().from("projects").select("status").is("deleted_at", null).limit(5000), []);
  const courses = useLoad<Course[]>(() => sb().from("courses").select("id,name,course_code,start_date,days,lifecycle_status,go_no_go_decision,readiness_percentage,projects(project_code)").not("project_id", "is", null).is("deleted_at", null)
    .not("lifecycle_status", "in", "(closed,cancelled,completed)").lte("start_date", addDays(today, 60)).order("start_date").limit(300) as never, [today]);
  const depts = useLoad<DeptStat[]>(() => sb().from("task_dept_stats").select("*"), []);
  const mine = useLoad<{ id: string }[]>(() => sb().from("tasks").select("id", { count: "exact", head: true }).eq("assignee_user_id", me).not("status", "in", "(completed,cancelled)").is("deleted_at", null) as never, [me]);
  const unassigned = useLoad<{ id: string }[]>(() => sb().from("tasks").select("id", { count: "exact", head: true }).is("assignee_user_id", null).not("status", "in", "(completed,cancelled)").is("deleted_at", null) as never, []);
  const recent = useLoad<(TaskHistory & { tasks: { title: string; task_code: string } | null })[]>(() => sb().from("task_history").select("*, tasks(title,task_code)").neq("field", "created").order("changed_at", { ascending: false }).limit(12) as never, []);
  if (!projects.data || !courses.data || !depts.data) return <Spinner />;
  const byStatus = projects.data.reduce<Record<string, number>>((a, p) => ({ ...a, [p.status]: (a[p.status] ?? 0) + 1 }), {});
  const openProjects = projects.data.filter((p) => !["completed", "cancelled"].includes(p.status)).length;
  const end = (c: Course) => addDays(c.start_date, c.days - 1);
  const active = courses.data.filter((c) => c.lifecycle_status === "in_progress" || (c.start_date <= today && end(c) >= today));
  const upcoming = courses.data.filter((c) => c.start_date > today && c.start_date <= addDays(today, 30));
  const noGo = courses.data.filter((c) => c.go_no_go_decision !== "go" && c.start_date > today && c.start_date <= addDays(today, 14) && !["in_progress", "go"].includes(c.lifecycle_status));
  const tot = depts.data.reduce((a, d) => ({ open: a.open + d.open_count, overdue: a.overdue + d.overdue_count, blocked: a.blocked + d.blocked_count }), { open: 0, overdue: 0, blocked: 0 });
  const maxOpen = Math.max(1, ...depts.data.map((d) => d.open_count));
  return (
    <div className="space-y-4">
      <PageHeader title="لوحة التشغيل" subtitle={`اليوم ${fmtD(today)} — كل رقم قابل للنقر`} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8">
        <Kpi label="مشاريع مفتوحة" value={openProjects} href="/ops/projects?status=open" />
        <Kpi label="كورسات جارية" value={active.length} href="/ops/courses?status=in_progress" tone="forest" />
        <Kpi label="كورسات خلال 30 يومًا" value={upcoming.length} href="/ops/courses?when=next30" />
        <Kpi label="بدون قرار GO (≤14 يومًا)" value={noGo.length} href="/ops/courses?status=no_decision" tone={noGo.length ? "warn" : "forest"} />
        <Kpi label="مهام مفتوحة" value={tot.open} href="/ops/tasks" />
        <Kpi label="مهام متأخرة" value={tot.overdue} href="/ops/tasks?f=overdue" tone={tot.overdue ? "danger" : "forest"} />
        <Kpi label="مهام متعطلة" value={tot.blocked} href="/ops/tasks?f=blocked" tone={tot.blocked ? "danger" : "forest"} />
        <Kpi label="مهامي المفتوحة" value={mine.count ?? "…"} href="/ops/tasks?f=mine" hint={unassigned.count ? `${unassigned.count} غير معيّنة` : undefined} />
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="card p-4">
          <h3 className="mb-3 text-sm font-bold">المشاريع حسب الحالة</h3>
          {!projects.data.length ? <Empty title="لا توجد مشاريع" hint="ابدأ بإضافة عميل ثم مشروع." action={ops.can("projects.create") ? <Link href="/ops/projects" className="btn-primary btn-sm">المشاريع</Link> : undefined} /> : (
            <ul className="space-y-1.5 text-sm">
              {(Object.keys(PROJECT_STATUS) as ProjectStatus[]).filter((k) => byStatus[k]).map((k) => (
                <li key={k}><Link href={`/ops/projects?status=${k}`} className="flex items-center justify-between rounded-lg px-2 py-1 hover:bg-sand-light"><Pill map={PROJECT_STATUS} value={k} /><b>{byStatus[k]}</b></Link></li>
              ))}
            </ul>
          )}
        </div>
        <div className="card p-4 lg:col-span-2">
          <h3 className="mb-3 text-sm font-bold">المهام حسب القسم</h3>
          {!depts.data.length ? <p className="text-sm text-muted">لا توجد مهام بعد.</p> : (
            <ul className="space-y-1.5 text-sm">
              {depts.data.filter((d) => d.open_count + d.completed_count > 0).sort((a, b) => b.open_count - a.open_count).map((d) => (
                <li key={d.department_id ?? "none"}>
                  <Link href={d.department_id ? `/ops/tasks?department=${d.department_id}` : "/ops/tasks"} className="grid grid-cols-[9rem_1fr_auto] items-center gap-2 rounded-lg px-2 py-1 hover:bg-sand-light">
                    <span className="truncate">{d.department_id ? ops.dept(d.department_id) : "بدون قسم"}</span>
                    <span className="h-2 rounded bg-sand"><span className="block h-2 rounded bg-navy" style={{ width: `${(d.open_count / maxOpen) * 100}%` }} /></span>
                    <span className="text-xs"><b>{d.open_count}</b> مفتوحة{d.overdue_count > 0 && <span className="font-bold text-danger"> · {d.overdue_count} متأخرة</span>}{d.blocked_count > 0 && <span className="text-danger"> · {d.blocked_count} متعطلة</span>}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <CourseList title="الكورسات الجارية والقادمة" items={[...active, ...upcoming.filter((c) => !active.includes(c))]} />
        <CourseList title="تحتاج قرار GO/NO-GO قريبًا" items={noGo} empty="كل الكورسات القريبة لديها قرار." />
      </div>
      <div className="card p-4">
        <h3 className="mb-3 text-sm font-bold">آخر التحديثات</h3>
        {!recent.data?.length ? <p className="text-sm text-muted">لا توجد تحديثات.</p> : (
          <ul className="divide-y divide-sand text-sm">
            {recent.data.map((h) => (
              <li key={h.id} className="py-2">
                <Link href={`/ops/task?id=${h.task_id}`} className="font-semibold hover:underline">{h.tasks?.title}</Link>
                <span className="text-xs text-muted"> · {HISTORY_FIELDS[h.field] ?? h.field}: {h.field === "status" ? TASK_STATUS[h.new_value as TaskStatus]?.label : h.field.endsWith("_id") ? "تغيير" : h.new_value}{h.reason ? ` · ${h.reason}` : ""} · {ops.person(h.changed_by)} · {fmtDT(h.changed_at)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function CourseList({ title, items, empty = "لا توجد كورسات." }: { title: string; items: Course[]; empty?: string }) {
  return (
    <div className="card p-4">
      <h3 className="mb-3 text-sm font-bold">{title}</h3>
      {!items.length ? <p className="text-sm text-muted">{empty}</p> : (
        <ul className="divide-y divide-sand text-sm">
          {items.slice(0, 12).map((c) => (
            <li key={c.id}><Link href={`/ops/course?id=${c.id}`} className="flex flex-wrap items-center gap-2 py-2 hover:bg-sand-light/50">
              <b>{c.name}</b><span className="text-xs text-muted">{c.projects?.project_code} · {fmtD(c.start_date)} · جاهزية {c.readiness_percentage}%</span>
              <span className="ms-auto"><Pill map={COURSE_STATUS} value={c.lifecycle_status} /></span>
            </Link></li>
          ))}
        </ul>
      )}
    </div>
  );
}
