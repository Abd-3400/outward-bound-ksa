"use client";
import Link from "next/link";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { isRequester } from "@/lib/nav";
import { sb } from "@/lib/supabase";
import { useAuth } from "@/lib/auth";
import { useLoad, useOps } from "@/lib/ops/data";
import type { CourseLifecycle, ProjectStatus, TaskHistory, TaskStatus } from "@/lib/ops/types";
import { COURSE_STATUS, HISTORY_FIELDS, PROJECT_STATUS, TASK_STATUS, todayRiyadh } from "@/lib/ops/labels";
import { PageHeader } from "@/components/ui";
import { Spinner } from "@/components/brand";
import { Empty, Kpi, Pill, fmtD, fmtDT } from "@/components/ops/ui";
import { DIR_NAMES, DirectorateHome, LeadCard } from "@/components/ops/home";
import { AlertList } from "@/components/ops/alerts";
import { useMyUnit } from "@/lib/nav";
import { useQueryParam } from "@/lib/hooks";

/** Each directorate gets its own home; the office and management can preview any of them. */
export default function Home() {
  const ops = useOps();
  const { profile } = useAuth();
  const router = useRouter();
  const unit = useMyUnit(profile);
  const as = useQueryParam("as");
  const requester = ops.ready && isRequester(ops.perms);
  const manager = !requester && (profile?.role === "admin" || ops.can("reports.view"));
  const mine = unit?.directorate && DIR_NAMES[unit.directorate] ? unit.directorate : "OPS";
  const view = manager && as && DIR_NAMES[as] ? as : mine;
  return (
    <div className="space-y-4">
      {manager && (
        <div className="flex flex-wrap items-center gap-1.5 text-xs" data-no-print>
          <span className="text-muted">الرئيسية كما تظهر لـ:</span>
          {Object.entries(DIR_NAMES).map(([k, l]) => (
            <button key={k} onClick={() => router.replace(k === mine ? "/ops" : `/ops?as=${k}`)}
              className={`rounded-full px-2.5 py-1 font-semibold ${view === k ? "bg-navy text-white" : "bg-sand-light text-ink"}`}>{l}</button>
          ))}
        </div>
      )}
      {requester || view === "OPS" ? <OfficeHome /> : <DirectorateHome code={view} />}
    </div>
  );
}

type Course = { id: string; name: string; course_code: string; start_date: string; days: number; lifecycle_status: CourseLifecycle; go_no_go_decision: string; readiness_percentage: number; projects: { project_code: string } | null };
type N = Record<string, number>;
type Ctl = { safety?: N; finance?: N; development?: N; internal?: N };
type DeptStat = { department_id: string | null; open_count: number; overdue_count: number; blocked_count: number; completed_count: number };
const addDays = (d: string, n: number) => { const x = new Date(d + "T00:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

function OfficeHome() {
  const ops = useOps();
  const { profile } = useAuth();
  const me = profile?.id ?? "";
  const today = todayRiyadh();
  const router = useRouter();
  // upper management only enters requests and reads the numbers: their home is the executive dashboard
  const requester = ops.ready && isRequester(ops.perms);
  useEffect(() => { if (requester) router.replace("/ops/executive"); }, [requester, router]);
  const projects = useLoad<{ status: ProjectStatus }[]>(() => sb().from("projects").select("status").is("deleted_at", null).limit(5000), []);
  const courses = useLoad<Course[]>(() => sb().from("courses").select("id,name,course_code,start_date,days,lifecycle_status,go_no_go_decision,readiness_percentage,projects(project_code)").not("project_id", "is", null).is("deleted_at", null)
    .not("lifecycle_status", "in", "(closed,cancelled,completed)").lte("start_date", addDays(today, 60)).order("start_date").limit(300) as never, [today]);
  const depts = useLoad<DeptStat[]>(() => sb().from("task_dept_stats").select("*"), []);
  const mine = useLoad<{ id: string }[]>(() => sb().from("tasks").select("id", { count: "exact", head: true }).eq("assignee_user_id", me).not("status", "in", "(completed,cancelled)").is("deleted_at", null) as never, [me]);
  const unassigned = useLoad<{ id: string }[]>(() => sb().from("tasks").select("id", { count: "exact", head: true }).is("assignee_user_id", null).not("status", "in", "(completed,cancelled)").is("deleted_at", null) as never, []);
  const ctl = useLoad<Ctl>(() => sb().rpc("ops_control_summary") as never, []);
  const recent = useLoad<(TaskHistory & { tasks: { title: string; task_code: string } | null })[]>(() => sb().from("task_history").select("*, tasks(title,task_code)").neq("field", "created").order("changed_at", { ascending: false }).limit(12) as never, []);
  if (requester || !projects.data || !courses.data || !depts.data) return <Spinner />;
  const byStatus = projects.data.reduce<Record<string, number>>((a, p) => ({ ...a, [p.status]: (a[p.status] ?? 0) + 1 }), {});
  const openProjects = projects.data.filter((p) => !["completed", "cancelled"].includes(p.status)).length;
  const end = (c: Course) => addDays(c.start_date, c.days - 1);
  const active = courses.data.filter((c) => c.lifecycle_status === "in_progress" || (c.start_date <= today && end(c) >= today));
  const upcoming = courses.data.filter((c) => c.start_date > today && c.start_date <= addDays(today, 30));
  const noGo = courses.data.filter((c) => c.go_no_go_decision !== "go" && c.start_date > today && c.start_date <= addDays(today, 14) && !["in_progress", "go"].includes(c.lifecycle_status));
  const tot = depts.data.reduce((a, d) => ({ open: a.open + d.open_count, overdue: a.overdue + d.overdue_count, blocked: a.blocked + d.blocked_count }), { open: 0, overdue: 0, blocked: 0 });
  // roll section numbers up to their directorate (the office counts as its own group)
  const groups = new Map<string, DeptStat & { id: string; name: string; sections: DeptStat[] }>();
  for (const d of depts.data.filter((x) => x.open_count + x.completed_count > 0)) {
    const dir = ops.directorateOf(d.department_id);
    const id = dir?.id ?? "none";
    const g = groups.get(id) ?? { id, name: dir?.name_ar ?? "بدون قسم", department_id: dir?.id ?? null, open_count: 0, overdue_count: 0, blocked_count: 0, completed_count: 0, sections: [] };
    g.open_count += d.open_count; g.overdue_count += d.overdue_count; g.blocked_count += d.blocked_count; g.completed_count += d.completed_count;
    if (d.department_id) g.sections.push(d);
    groups.set(id, g);
  }
  const byDir = [...groups.values()].sort((a, b) => b.open_count - a.open_count);
  byDir.forEach((g) => g.sections.sort((a, b) => b.open_count - a.open_count));
  const maxOpen = Math.max(1, ...byDir.map((d) => d.open_count));
  return (
    <div className="space-y-4">
      <PageHeader title="الرئيسية" subtitle={`اليوم ${fmtD(today)} — كل رقم قابل للنقر`} />
      <LeadCard />
      <AlertList dir="OPS" title="قرارات وتنبيهات تنتظر المكتب" empty="لا قرارات معلقة على المكتب" />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-8" data-tour="kpis">
        <Kpi label="طلبات تشغيل مفتوحة" value={openProjects} href="/ops/projects?status=open" />
        <Kpi label="كورسات جارية" value={active.length} href="/ops/courses?status=in_progress" tone="forest" />
        <Kpi label="كورسات خلال 30 يومًا" value={upcoming.length} href="/ops/courses?when=next30" />
        <Kpi label="بدون قرار GO (≤14 يومًا)" value={noGo.length} href="/ops/courses?status=no_decision" tone={noGo.length ? "warn" : "forest"} />
        <Kpi label="مهام مفتوحة" value={tot.open} href="/ops/tasks" />
        <Kpi label="مهام متأخرة" value={tot.overdue} href="/ops/tasks?f=overdue" tone={tot.overdue ? "danger" : "forest"} />
        <Kpi label="مهام متعطلة" value={tot.blocked} href="/ops/tasks?f=blocked" tone={tot.blocked ? "danger" : "forest"} />
        <Kpi label="مهامي المفتوحة" value={mine.count ?? "…"} href="/ops/tasks?f=mine" hint={unassigned.count ? `${unassigned.count} غير معيّنة` : undefined} />
      </div>
      {ctl.data && <Control c={ctl.data} />}
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="card p-4">
          <h3 className="mb-3 text-sm font-bold">طلبات التشغيل حسب الحالة</h3>
          {!projects.data.length ? <Empty title="لا توجد طلبات تشغيل" hint="ابدأ بإدخال طلب تشغيل." action={ops.can("projects.create") ? <Link href="/ops/projects" className="btn-primary btn-sm">طلبات التشغيل</Link> : undefined} /> : (
            <ul className="space-y-1.5 text-sm">
              {(Object.keys(PROJECT_STATUS) as ProjectStatus[]).filter((k) => byStatus[k]).map((k) => (
                <li key={k}><Link href={`/ops/projects?status=${k}`} className="flex items-center justify-between rounded-lg px-2 py-1 hover:bg-sand-light"><Pill map={PROJECT_STATUS} value={k} /><b>{byStatus[k]}</b></Link></li>
              ))}
            </ul>
          )}
        </div>
        <div className="card p-4 lg:col-span-2">
          <h3 className="mb-3 text-sm font-bold">المهام حسب الإدارة</h3>
          {!byDir.length ? <p className="text-sm text-muted">لا توجد مهام بعد.</p> : (
            <ul className="space-y-2 text-sm">
              {byDir.map((g) => (
                <li key={g.id}>
                  <Bar href={g.id !== "none" ? `/ops/tasks?department=${g.id}` : "/ops/tasks"} label={g.name} s={g} max={maxOpen} strong />
                  {g.sections.length > 1 && (
                    <ul className="ms-4 mt-0.5 space-y-0.5 border-s border-sand ps-2">
                      {g.sections.map((d) => <li key={d.department_id ?? "x"}><Bar href={`/ops/tasks?department=${d.department_id}`} label={ops.dept(d.department_id)} s={d} max={maxOpen} /></li>)}
                    </ul>
                  )}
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

function Bar({ href, label, s, max, strong }: { href: string; label: string; s: DeptStat; max: number; strong?: boolean }) {
  return (
    <Link href={href} className="grid grid-cols-[minmax(0,11rem)_1fr_auto] items-center gap-2 rounded-lg px-2 py-1 hover:bg-sand-light">
      <span className={`truncate ${strong ? "font-semibold" : "text-muted"}`}>{label}</span>
      <span className="h-2 rounded bg-sand"><span className={`block h-2 rounded ${strong ? "bg-navy" : "bg-navy/50"}`} style={{ width: `${(s.open_count / max) * 100}%` }} /></span>
      <span className="text-xs tabular-nums"><b>{s.open_count}</b> مفتوحة{s.overdue_count > 0 && <span className="font-bold text-danger"> · {s.overdue_count} متأخرة</span>}{s.blocked_count > 0 && <span className="text-danger"> · {s.blocked_count} متعطلة</span>}</span>
    </Link>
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

/** Control tower: risks, incidents, development, internal work and decisions — each block only for those allowed to see it. */
function Control({ c }: { c: Ctl }) {
  const s = c.safety, d = c.development, i = c.internal;
  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4" data-tour="control">
      {i && <Block title="القرارات والأعمال الداخلية" href="/ops/internal" rows={[
        ["قرارات بانتظاري", i.decisions_mine, "/ops/internal?tab=decisions", i.decisions_mine ? "warn" : undefined],
        ["قرارات معلقة (متأخرة)", `${i.decisions_pending} (${i.decisions_overdue})`, "/ops/internal?tab=decisions", i.decisions_overdue ? "danger" : undefined],
        ["طلبات تغيير بانتظار الاعتماد", i.change_requests_pending, undefined, i.change_requests_pending ? "warn" : undefined],
        ["طلبات داخلية مفتوحة (متأخرة)", `${i.requests_open} (${i.requests_overdue})`, "/ops/internal?tab=requests", i.requests_overdue ? "danger" : undefined],
        ["مهام داخلية مفتوحة", i.internal_tasks_open, "/ops/tasks"],
        ["عوائق مفتوحة / مصعّدة", `${i.issues_open} / ${i.issues_escalated}`, "/ops/internal?tab=issues", i.issues_escalated ? "danger" : undefined],
        ["إجراءات اجتماعات مفتوحة", i.meeting_actions_open, "/ops/internal?tab=meetings"],
      ]} />}
      {s && <Block title="المخاطر والحوادث" href="/ops/safety" rows={[
        ["مخاطر مفتوحة (مرتفعة)", `${s.risks_open} (${s.risks_high})`, "/ops/safety", s.risks_high ? "danger" : undefined],
        ["بانتظار اعتماد التقييم", s.risks_pending_approval, "/ops/safety", s.risks_pending_approval ? "warn" : undefined],
        ["مراجعات مخاطر متأخرة", s.risks_review_overdue, "/ops/safety", s.risks_review_overdue ? "danger" : undefined],
        ["حوادث مفتوحة (جسيمة)", `${s.incidents_open} (${s.incidents_serious_open})`, "/ops/safety?tab=incidents", s.incidents_serious_open ? "danger" : undefined],
        ["حوادث آخر 30 يومًا", s.incidents_30d, "/ops/safety?tab=incidents"],
        ["إجراءات تصحيحية متأخرة", s.actions_overdue, "/ops/safety?tab=actions", s.actions_overdue ? "danger" : undefined],
      ]} />}
      {d && <Block title="مبادرات التطوير" href="/ops/development" rows={[
        ["مبادرات نشطة", d.active, "/ops/development"],
        ["متوقفة", d.blocked, "/ops/development", d.blocked ? "danger" : undefined],
        ["متأخرة عن المستهدف", d.overdue, "/ops/development", d.overdue ? "danger" : undefined],
        ["مخرجات بانتظار الاعتماد", d.deliverables_pending, "/ops/development", d.deliverables_pending ? "warn" : undefined],
        ["اكتملت آخر 90 يومًا", d.completed_90d, "/ops/development", "forest"],
      ]} />}
    </div>
  );
}
function Block({ title, href, rows }: { title: string; href: string; rows: [string, number | string, string | undefined, ("warn" | "danger" | "forest")?][] }) {
  const tone = { warn: "text-warn", danger: "text-danger", forest: "text-forest" };
  return (
    <div className="card p-4">
      <Link href={href} className="mb-2 block text-sm font-bold hover:underline">{title}</Link>
      <ul className="space-y-1 text-sm">{rows.map(([l, v, h, t]) => (
        <li key={l}><Link href={h ?? href} className="flex items-center justify-between gap-2 rounded-lg px-2 py-1 hover:bg-sand-light"><span className="text-muted">{l}</span><b className={t ? tone[t] : ""}>{v}</b></Link></li>
      ))}</ul>
    </div>
  );
}
