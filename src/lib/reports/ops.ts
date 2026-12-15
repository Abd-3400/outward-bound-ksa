import "server-only";
/**
 * Operations reports (§6.9). Every query runs with the CALLER's Supabase client, so row-level security decides
 * what each person sees: the same report shows different rows to a finance user and to a department manager.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Cell, Column, ReportDoc, Section } from "./doc";

export interface OpsFilters { from?: string; to?: string; project?: string; department?: string }
export const OPS_REPORTS: { key: string; title: string; hint: string; perm?: string }[] = [
  { key: "projects", title: "تقرير طلبات التشغيل", hint: "حالة كل طلب، التقدم، الكورسات، المهام المفتوحة والمتأخرة" },
  { key: "courses", title: "تقرير الكورسات", hint: "الكورسات حسب الفترة: الحالة، الجاهزية، قرار GO/NO-GO، المشاركون المخطط لهم" },
  { key: "dept_tasks", title: "مهام الأقسام", hint: "المفتوح والمتأخر والمتعطل والمنجز لكل قسم، مع قائمة المهام المفتوحة" },
  { key: "readiness", title: "تقرير الجاهزية", hint: "الكورسات القادمة: الجاهزية، اللوجستيات المعلقة، المعدات، المخاطر، خطة الطوارئ" },
  { key: "overdue", title: "المهام المتأخرة", hint: "كل مهمة تجاوزت استحقاقها مع المسؤول وعدد أيام التأخير" },
  { key: "finance", title: "الميزانيات والمصروفات", hint: "المعتمد والملتزم والفعلي والانحراف لكل مشروع وكورس، والصرف حسب الفئة", perm: "finance.view" },
  { key: "development", title: "تقرير التطوير", hint: "مبادرات التطوير: الحالة، التقدم، المهام والمخرجات والتأخر" },
  { key: "safety", title: "السلامة والمخاطر", hint: "سجل المخاطر، الحوادث حسب الخطورة (بدون تفاصيل مقيدة)، الإجراءات التصحيحية", perm: "safety.view" },
  { key: "monthly", title: "الأداء الشهري", hint: "مؤشرات الفترة: الكورسات، المهام المنجزة، الحوادث، الصرف، المبادرات والطلبات" },
];

const L: Record<string, Record<string, string>> = {
  project: { lead: "فرصة", received: "مستلم", planning: "تخطيط", active: "نشط", on_hold: "معلّق", closing: "قيد الإغلاق", completed: "مكتمل", cancelled: "ملغى" },
  course: { draft: "مسودة", planning: "تخطيط", preparation: "تجهيز", readiness_review: "مراجعة الجاهزية", ready: "جاهز", go: "GO", no_go: "NO-GO", in_progress: "قيد التنفيذ", completed: "مكتمل", closed: "مغلق", cancelled: "ملغى" },
  task: { not_started: "لم تبدأ", planned: "مخططة", in_progress: "قيد التنفيذ", waiting: "بانتظار", blocked: "متعطلة", completed: "منجزة", cancelled: "ملغاة" },
  prio: { critical: "حرجة", high: "عالية", medium: "متوسطة", low: "منخفضة" },
  init: { backlog: "مقترحة", planned: "مخططة", in_progress: "قيد التنفيذ", waiting: "بانتظار", blocked: "متوقفة", completed: "مكتملة", cancelled: "ملغاة" },
  sev: { minor: "بسيط", moderate: "متوسط", major: "كبير", critical: "حرج" },
  risk: { low: "منخفض", medium: "متوسط", high: "مرتفع" },
  go: { pending: "لم يُتخذ", go: "GO", no_go: "NO-GO" },
};
const lab = (m: string, v: unknown) => (v == null ? "—" : L[m]?.[String(v)] ?? String(v));
const num = (v: unknown) => (v == null ? 0 : Number(v));
const sar = (v: unknown) => Math.round(num(v) * 100) / 100;
const today = () => new Date(Date.now() + 3 * 3600e3).toISOString().slice(0, 10);

async function q<T = Record<string, unknown>>(p: PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const { data, error } = await p;
  if (error) throw new Error(error.message);
  return (data ?? []) as T[];
}
type R = Record<string, unknown>;
const table = (title: string, columns: Column[], rows: Record<string, Cell>[], empty = "لا توجد بيانات"): Section => ({ kind: "table", title, columns, rows, empty });

async function names(db: SupabaseClient) {
  const [d, p] = await Promise.all([q<R>(db.from("departments").select("id,name_ar,parent_id")), q<R>(db.from("profiles").select("id,full_name"))]);
  const dm = new Map(d.map((x) => [x.id as string, x.name_ar as string]));
  const kids = (id: string) => [id, ...d.filter((x) => x.parent_id === id).map((x) => x.id as string)];
  const pm = new Map(p.map((x) => [x.id as string, x.full_name as string]));
  return { units: kids, dept: (id: unknown) => (id ? dm.get(id as string) ?? "—" : "—"), person: (id: unknown) => (id ? pm.get(id as string) ?? "—" : "—") };
}

function filterLabels(f: OpsFilters, n: { dept: (x: unknown) => string }, projectName?: string) {
  const out: string[] = [];
  if (f.from || f.to) out.push(`الفترة: ${f.from ?? "البداية"} — ${f.to ?? "اليوم"}`);
  if (f.project) out.push(`المشروع: ${projectName ?? "—"}`);
  if (f.department) out.push(`القسم: ${n.dept(f.department)}`);
  return out.length ? out : ["الكل (حسب صلاحياتك)"];
}

export async function buildOpsReport(db: SupabaseClient, key: string, f: OpsFilters): Promise<ReportDoc> {
  const def = OPS_REPORTS.find((r) => r.key === key)!;
  const n = await names(db);
  const proj = f.project ? (await q<R>(db.from("projects").select("project_code,project_name").eq("id", f.project)))[0] : undefined;
  const sections: Section[] = [];
  const t = today();

  if (key === "projects") {
    let x = db.from("projects_v").select("*").is("deleted_at", null).order("project_code");
    if (f.project) x = x.eq("id", f.project);
    if (f.from) x = x.gte("end_date", f.from);
    if (f.to) x = x.lte("start_date", f.to);
    const rows = await q<R>(x.limit(5000));
    sections.push({ kind: "kpis", title: "الملخص", items: [
      { label: "عدد المشاريع", value: String(rows.length) },
      { label: "نشطة", value: String(rows.filter((r) => r.status === "active").length) },
      { label: "مهام متأخرة", value: String(rows.reduce((s, r) => s + num(r.overdue_tasks), 0)) },
      { label: "متوسط التقدم", value: `${rows.length ? Math.round(rows.reduce((s, r) => s + num(r.progress), 0) / rows.length) : 0}%` },
    ] });
    sections.push(table("المشاريع", [
      { key: "code", label: "الرمز" }, { key: "name", label: "المشروع", width: 30 }, { key: "client", label: "الجهة الطالبة" }, { key: "status", label: "الحالة" },
      { key: "pm", label: "مدير المشروع" }, { key: "start", label: "البداية" }, { key: "end", label: "النهاية" }, { key: "progress", label: "التقدم %", num: true },
      { key: "courses", label: "الكورسات", num: true }, { key: "open", label: "مهام مفتوحة", num: true }, { key: "overdue", label: "متأخرة", num: true },
    ], rows.map((r) => ({ code: r.project_code as string, name: r.project_name as string, client: (r.client_name as string) ?? "—", status: lab("project", r.status),
      pm: (r.project_manager_name as string) ?? "—", start: (r.start_date as string) ?? "—", end: (r.end_date as string) ?? "—", progress: num(r.progress),
      courses: num(r.courses_count), open: num(r.open_tasks), overdue: num(r.overdue_tasks) }))));
  }

  if (key === "courses" || key === "readiness") {
    const sel: string = "id,course_code,name,start_date,days,lifecycle_status,readiness_percentage,go_no_go_decision,planned_participants,project_id,projects(project_code,project_name),sites:location_id(name)";
    let x = db.from("courses").select(sel)
      .is("deleted_at", null).not("project_id", "is", null).order("start_date");
    if (f.project) x = x.eq("project_id", f.project);
    if (key === "readiness") x = x.gte("start_date", f.from ?? t).not("lifecycle_status", "in", "(closed,cancelled,completed)");
    else if (f.from) x = x.gte("start_date", f.from);
    if (f.to) x = x.lte("start_date", f.to);
    const rows = await q<R>(x.limit(5000));
    if (key === "courses") {
      sections.push({ kind: "kpis", title: "الملخص", items: [
        { label: "عدد الكورسات", value: String(rows.length) },
        { label: "المشاركون المخطط لهم", value: String(rows.reduce((s, r) => s + num(r.planned_participants), 0)) },
        { label: "بقرار GO", value: String(rows.filter((r) => r.go_no_go_decision === "go").length) },
        { label: "منتهية/مغلقة", value: String(rows.filter((r) => ["completed", "closed"].includes(String(r.lifecycle_status))).length) },
      ] });
      sections.push(table("الكورسات", [
        { key: "code", label: "الرمز" }, { key: "name", label: "الكورس", width: 28 }, { key: "project", label: "المشروع" }, { key: "site", label: "الموقع" },
        { key: "start", label: "البداية" }, { key: "days", label: "الأيام", num: true }, { key: "planned", label: "المشاركون", num: true },
        { key: "status", label: "الحالة" }, { key: "ready", label: "الجاهزية %", num: true }, { key: "go", label: "القرار" },
      ], rows.map((r) => ({ code: r.course_code as string, name: r.name as string, project: ((r.projects as R | null)?.project_code as string) ?? "—",
        site: ((r.sites as R | null)?.name as string) ?? "—", start: r.start_date as string, days: num(r.days), planned: num(r.planned_participants),
        status: lab("course", r.lifecycle_status), ready: num(r.readiness_percentage), go: lab("go", r.go_no_go_decision) }))));
    } else {
      const ids = rows.map((r) => r.id as string);
      const ops = ids.length ? await q<R>(db.from("course_ops_summary_v").select("*").in("course_id", ids)) : [];
      const om = new Map(ops.map((o) => [o.course_id as string, o]));
      sections.push({ kind: "kpis", title: "الملخص", items: [
        { label: "كورسات قادمة", value: String(rows.length) },
        { label: "جاهزية أقل من 80%", value: String(rows.filter((r) => num(r.readiness_percentage) < 80).length) },
        { label: "بدون قرار GO", value: String(rows.filter((r) => r.go_no_go_decision !== "go").length) },
        { label: "تعارض مواقع", value: String(ops.filter((o) => num(o.site_conflicts) > 0).length) },
      ] });
      sections.push(table("جاهزية الكورسات القادمة", [
        { key: "code", label: "الرمز" }, { key: "name", label: "الكورس", width: 26 }, { key: "start", label: "البداية" }, { key: "ready", label: "الجاهزية %", num: true },
        { key: "go", label: "القرار" }, { key: "log", label: "لوجستيات معلقة", num: true }, { key: "eq", label: "معدات لم تُصرف", num: true },
        { key: "risks", label: "مخاطر مفتوحة", num: true }, { key: "high", label: "مخاطر مرتفعة", num: true }, { key: "plan", label: "خطة الطوارئ" }, { key: "conf", label: "تعارض الموقع", num: true },
      ], rows.map((r) => { const o = om.get(r.id as string) ?? {}; return { code: r.course_code as string, name: r.name as string, start: r.start_date as string,
        ready: num(r.readiness_percentage), go: lab("go", r.go_no_go_decision), log: num(o.logistics_open), eq: num(o.equipment_planned), risks: num(o.risks_open),
        high: num(o.risks_high), plan: o.emergency_plan_status ? String(o.emergency_plan_status) : "لا توجد", conf: num(o.site_conflicts) }; })));
    }
  }

  if (key === "dept_tasks" || key === "overdue") {
    const stats = key === "dept_tasks" ? await q<R>(db.from("task_dept_stats").select("*")) : [];
    let x = db.from("tasks_v").select("task_code,title,status,priority,due_date,department_id,assignee_name,project_code,course_code,initiative_code,workstream,is_overdue,last_update")
      .not("status", "in", "(completed,cancelled)").order("due_date", { nullsFirst: false });
    if (key === "overdue") x = x.eq("is_overdue", true);
    if (f.department) x = x.in("department_id", n.units(f.department));
    if (f.project) x = x.eq("project_id", f.project);
    if (f.from) x = x.gte("due_date", f.from);
    if (f.to) x = x.lte("due_date", f.to);
    const rows = await q<R>(x.limit(5000));
    if (key === "dept_tasks") {
      const st = stats.filter((s) => !f.department || n.units(f.department).includes(s.department_id as string));
      sections.push({ kind: "chart", title: "المهام المفتوحة حسب القسم", chart: { type: "bar", labels: st.map((s) => n.dept(s.department_id)), series: [
        { name: "مفتوحة", values: st.map((s) => num(s.open_count)) }, { name: "متأخرة", values: st.map((s) => num(s.overdue_count)), color: "#B42318" }] } });
      sections.push(table("ملخص الأقسام", [{ key: "d", label: "القسم" }, { key: "o", label: "مفتوحة", num: true }, { key: "od", label: "متأخرة", num: true }, { key: "b", label: "متعطلة", num: true }, { key: "c", label: "منجزة", num: true }],
        st.map((s) => ({ d: n.dept(s.department_id), o: num(s.open_count), od: num(s.overdue_count), b: num(s.blocked_count), c: num(s.completed_count) }))));
    } else {
      sections.push({ kind: "kpis", title: "الملخص", items: [{ label: "مهام متأخرة", value: String(rows.length) },
        { label: "حرجة/عالية", value: String(rows.filter((r) => ["critical", "high"].includes(String(r.priority))).length) },
        { label: "بدون مسؤول", value: String(rows.filter((r) => !r.assignee_name).length) }] });
    }
    const late = (d: unknown) => (d ? Math.max(0, Math.round((Date.parse(t) - Date.parse(String(d))) / 864e5)) : 0);
    sections.push(table(key === "overdue" ? "المهام المتأخرة" : "المهام المفتوحة", [
      { key: "code", label: "الرمز" }, { key: "title", label: "المهمة", width: 34 }, { key: "dept", label: "القسم" }, { key: "who", label: "المسؤول" },
      { key: "ctx", label: "المشروع/المبادرة" }, { key: "prio", label: "الأولوية" }, { key: "status", label: "الحالة" }, { key: "due", label: "الاستحقاق" },
      ...(key === "overdue" ? [{ key: "late", label: "أيام التأخير", num: true }] : []),
    ], rows.map((r) => ({ code: r.task_code as string, title: r.title as string, dept: n.dept(r.department_id), who: (r.assignee_name as string) ?? "غير معيّن",
      ctx: [r.project_code, r.course_code, r.initiative_code].filter(Boolean).join(" / ") || "داخلي", prio: lab("prio", r.priority), status: lab("task", r.status),
      due: (r.due_date as string) ?? "—", late: late(r.due_date) }))));
  }

  if (key === "finance") {
    const [ov, cat] = await Promise.all([q<R>(db.rpc("finance_overview")), q<R>(db.rpc("spend_by_category", { p_from: f.from ?? null, p_to: f.to ?? null, p_project: f.project ?? null }))]);
    const rows = ov.filter((r) => !f.project || r.project_id === f.project || r.id === f.project);
    const proj = rows.filter((r) => r.scope === "project");
    const s = (k: string) => proj.reduce((a, r) => a + num(r[k]), 0);
    sections.push({ kind: "kpis", title: "الملخص (مستوى المشاريع)", items: [
      { label: "الميزانية المعتمدة", value: `${s("approved_budget").toLocaleString("en")} ر.س` }, { label: "الملتزم به", value: `${s("committed").toLocaleString("en")} ر.س` },
      { label: "الفعلي", value: `${s("actual").toLocaleString("en")} ر.س` }, { label: "المتبقي", value: `${s("remaining").toLocaleString("en")} ر.س` },
      { label: "تجاوزت الميزانية", value: String(proj.filter((r) => num(r.approved_budget) > 0 && num(r.actual) > num(r.approved_budget)).length) },
    ] });
    sections.push(table("الميزانية مقابل الفعلي", [
      { key: "scope", label: "المستوى" }, { key: "code", label: "الرمز" }, { key: "name", label: "الاسم", width: 28 }, { key: "approved", label: "المعتمد", num: true },
      { key: "committed", label: "الملتزم", num: true }, { key: "actual", label: "الفعلي", num: true }, { key: "remaining", label: "المتبقي", num: true },
      { key: "variance", label: "الانحراف", num: true }, { key: "util", label: "الاستخدام %", num: true },
    ], rows.map((r) => ({ scope: r.scope === "project" ? "مشروع" : r.scope === "course" ? "كورس" : "مبادرة", code: (r.code as string) ?? "—", name: (r.name as string) ?? "—",
      approved: sar(r.approved_budget), committed: sar(r.committed), actual: sar(r.actual), remaining: sar(r.remaining),
      variance: sar(num(r.actual) - num(r.approved_budget)), util: num(r.approved_budget) ? Math.round((num(r.actual) / num(r.approved_budget)) * 1000) / 10 : 0 }))));
    sections.push(table("الصرف حسب فئة التكلفة", [{ key: "c", label: "الفئة" }, { key: "a", label: "الفعلي (ر.س)", num: true }, { key: "n", label: "عدد المصروفات", num: true }],
      cat.map((c) => ({ c: (c.name_ar as string) ?? (c.category as string), a: sar(c.actual), n: num(c.expenses) }))));
  }

  if (key === "development") {
    let x = db.from("initiatives_v").select("*").order("target_date", { nullsFirst: false });
    if (f.department) x = x.in("department_id", n.units(f.department));
    if (f.from) x = x.gte("target_date", f.from);
    if (f.to) x = x.lte("start_date", f.to);
    const rows = await q<R>(x.limit(2000));
    sections.push({ kind: "kpis", title: "الملخص", items: [
      { label: "المبادرات", value: String(rows.length) }, { label: "قيد التنفيذ", value: String(rows.filter((r) => r.status === "in_progress").length) },
      { label: "متأخرة", value: String(rows.filter((r) => r.is_overdue).length) }, { label: "مكتملة", value: String(rows.filter((r) => r.status === "completed").length) },
    ] });
    sections.push(table("مبادرات التطوير", [
      { key: "code", label: "الرمز" }, { key: "title", label: "المبادرة", width: 32 }, { key: "area", label: "المجال" }, { key: "owner", label: "المسؤول" },
      { key: "status", label: "الحالة" }, { key: "progress", label: "التقدم %", num: true }, { key: "tasks", label: "مهام مفتوحة", num: true },
      { key: "late", label: "مهام متأخرة", num: true }, { key: "deliv", label: "مخرجات معتمدة" }, { key: "target", label: "المستهدف" },
    ], rows.map((r) => ({ code: r.initiative_code as string, title: r.title as string, area: (r.area_name as string) ?? "", owner: n.person(r.owner_user_id),
      status: lab("init", r.status), progress: num(r.progress), tasks: num(r.open_tasks), late: num(r.overdue_tasks),
      deliv: `${num(r.deliverables_approved)} / ${num(r.deliverables)}`, target: (r.target_date as string) ?? "—" }))));
  }

  if (key === "safety") {
    let rx = db.from("risk_register_v").select("*").in("status", ["draft", "under_review", "approved"]).order("risk_score", { ascending: false });
    if (f.project) rx = rx.eq("project_id", f.project);
    let ix = db.from("incidents").select("incident_code,incident_datetime,severity,investigation_status,incident_type,course_id").order("incident_datetime", { ascending: false });
    if (f.from) ix = ix.gte("incident_datetime", f.from);
    if (f.to) ix = ix.lte("incident_datetime", `${f.to}T23:59:59`);
    if (f.project) ix = ix.eq("project_id", f.project);
    const [risks, inc, ca] = await Promise.all([q<R>(rx.limit(3000)), q<R>(ix.limit(3000)), q<R>(db.from("corrective_actions").select("status,due_date").in("status", ["open", "in_progress"]))]);
    const bySev = Object.keys(L.sev).map((k) => inc.filter((i) => i.severity === k).length);
    sections.push({ kind: "kpis", title: "الملخص", items: [
      { label: "مخاطر مفتوحة", value: String(risks.length) }, { label: "مخاطر مرتفعة", value: String(risks.filter((r) => r.residual_level === "high" || r.risk_level === "high").length) },
      { label: "مراجعات متأخرة", value: String(risks.filter((r) => r.review_overdue).length) }, { label: "الحوادث في الفترة", value: String(inc.length) },
      { label: "حوادث مفتوحة", value: String(inc.filter((i) => i.investigation_status !== "closed").length) },
      { label: "إجراءات تصحيحية متأخرة", value: String(ca.filter((c) => c.due_date && String(c.due_date) < t).length) },
    ] });
    sections.push({ kind: "chart", title: "الحوادث حسب الخطورة", chart: { type: "bar", labels: Object.values(L.sev), series: [{ name: "الحوادث", values: bySev }] } });
    sections.push(table("سجل المخاطر المفتوحة", [
      { key: "code", label: "الرمز" }, { key: "course", label: "الكورس" }, { key: "activity", label: "النشاط" }, { key: "hazard", label: "الخطر", width: 30 },
      { key: "score", label: "الدرجة", num: true }, { key: "level", label: "المستوى" }, { key: "res", label: "المتبقية", num: true }, { key: "review", label: "المراجعة" },
    ], risks.map((r) => ({ code: r.risk_code as string, course: (r.course_code as string) ?? "—", activity: (r.activity_name as string) ?? "—", hazard: r.hazard as string,
      score: num(r.risk_score), level: lab("risk", r.risk_level), res: r.residual_score == null ? null : num(r.residual_score), review: (r.review_date as string) ?? "—" }))));
    sections.push(table("الحوادث (بدون تفاصيل شخصية)", [{ key: "code", label: "الرمز" }, { key: "at", label: "التاريخ" }, { key: "sev", label: "الخطورة" }, { key: "st", label: "التحقيق" }],
      inc.map((i) => ({ code: i.incident_code as string, at: String(i.incident_datetime).slice(0, 10), sev: lab("sev", i.severity), st: i.investigation_status === "closed" ? "مغلق" : "مفتوح" }))));
  }

  if (key === "monthly") {
    const from = f.from ?? `${t.slice(0, 7)}-01`; const to = f.to ?? t;
    const cnt = async (p: PromiseLike<{ count: number | null; error: { message: string } | null }>) => { const r = await p; if (r.error) throw new Error(r.error.message); return r.count ?? 0; };
    const head = { count: "exact" as const, head: true };
    const [courses, done, created, incidents, initDone, reqDone, exp] = await Promise.all([
      cnt(db.from("courses").select("id", head).not("project_id", "is", null).is("deleted_at", null).gte("start_date", from).lte("start_date", to)),
      cnt(db.from("tasks").select("id", head).is("deleted_at", null).eq("status", "completed").gte("completed_at", from).lte("completed_at", `${to}T23:59:59`)),
      cnt(db.from("tasks").select("id", head).is("deleted_at", null).gte("created_at", from).lte("created_at", `${to}T23:59:59`)),
      cnt(db.from("incidents").select("id", head).gte("incident_datetime", from).lte("incident_datetime", `${to}T23:59:59`)),
      cnt(db.from("development_initiatives").select("id", head).eq("status", "completed").gte("completed_at", from).lte("completed_at", `${to}T23:59:59`)),
      cnt(db.from("internal_requests").select("id", head).eq("status", "completed").gte("completed_at", from).lte("completed_at", `${to}T23:59:59`)),
      q<R>(db.from("expenses").select("amount_sar").eq("approval_status", "approved").gte("expense_date", from).lte("expense_date", to).limit(10000)),
    ]);
    const parts = await q<R>(db.from("courses").select("planned_participants").not("project_id", "is", null).is("deleted_at", null).gte("start_date", from).lte("start_date", to));
    sections.push({ kind: "kpis", title: `مؤشرات الفترة ${from} — ${to}`, items: [
      { label: "كورسات بدأت", value: String(courses) }, { label: "المشاركون المخطط لهم", value: String(parts.reduce((s, r) => s + num(r.planned_participants), 0)) },
      { label: "مهام أُنجزت", value: String(done) }, { label: "مهام أُنشئت", value: String(created) },
      { label: "الحوادث", value: String(incidents) }, { label: "الصرف المعتمد", value: `${exp.reduce((s, e) => s + num(e.amount_sar), 0).toLocaleString("en")} ر.س`, hint: "يظهر لمن يملك صلاحية المالية" },
      { label: "مبادرات تطوير اكتملت", value: String(initDone) }, { label: "طلبات داخلية أُنجزت", value: String(reqDone) },
    ] });
    // completion trend over the last six months
    const months: string[] = []; const d0 = new Date(`${to.slice(0, 7)}-01T00:00:00Z`);
    for (let i = 5; i >= 0; i--) { const d = new Date(d0); d.setUTCMonth(d.getUTCMonth() - i); months.push(d.toISOString().slice(0, 7)); }
    const comp = await q<R>(db.from("tasks").select("completed_at").eq("status", "completed").is("deleted_at", null).gte("completed_at", `${months[0]}-01`).limit(20000));
    sections.push({ kind: "chart", title: "المهام المنجزة شهريًا", chart: { type: "line", labels: months, series: [{ name: "منجزة", values: months.map((m) => comp.filter((c) => String(c.completed_at).startsWith(m)).length) }] } });
  }

  return { key: `ops-${key}`, title: def.title, subtitle: proj ? `${proj.project_code} · ${proj.project_name}` : "تقرير التشغيل", filters: filterLabels(f, n, proj?.project_name as string | undefined), generatedAt: new Date(), sections };
}

/** CSV (UTF-8 with BOM so Excel shows Arabic): every table section, separated by its title. */
export function renderCsv(d: ReportDoc): string {
  const esc = (v: Cell) => { const s = v == null ? "" : String(v); return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const out: string[] = [];
  for (const s of d.sections) {
    if (s.kind !== "table") continue;
    if (out.length) out.push("");
    out.push(esc(s.title));
    out.push(s.columns.map((c) => esc(c.label)).join(","));
    for (const r of s.rows) out.push(s.columns.map((c) => esc(r[c.key] ?? null)).join(","));
  }
  return "﻿" + out.join("\r\n");
}
