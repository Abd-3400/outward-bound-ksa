"use client";
import { useState } from "react";
import { useAuth } from "@/lib/auth";
import Link from "next/link";
import { AlertTriangle, ArrowDownUp, CalendarDays, Columns3, Download, List, Plus } from "lucide-react";
import { sb } from "@/lib/supabase";
import { likeQ, range, useLoad, useOps } from "@/lib/ops/data";
import type { Priority, Task, TaskStatus, TaskV } from "@/lib/ops/types";
import { PRIORITY, TASK_STATUS, WORKSTREAM, todayRiyadh } from "@/lib/ops/labels";
import { Badge, Field, Modal, useToast } from "@/components/ui";
import { Spinner } from "@/components/brand";
import { Empty, Pager, Pick, Pill, Progress, SearchBox, fmtD } from "./ui";
import { TaskForm } from "./forms";
import { SavedViews } from "./SavedViews";

export interface TaskScope { project_id?: string; program_id?: string; course_id?: string; parent_task_id?: string; development_initiative_id?: string }
export interface TaskFilters {
  q: string; status: string; priority: string; department: string; role: string; assignee: string; workstream: string;
  project: string; course: string; from: string; to: string; overdue: boolean; blocked: boolean; mine: boolean; myDept: boolean;
}
export const EMPTY_FILTERS: TaskFilters = { q: "", status: "open", priority: "", department: "", role: "", assignee: "", workstream: "", project: "", course: "", from: "", to: "", overdue: false, blocked: false, mine: false, myDept: false };

type View = "list" | "board" | "calendar";
const SORTS: { key: keyof TaskV; label: string }[] = [
  { key: "due_date", label: "الاستحقاق" }, { key: "priority", label: "الأولوية" }, { key: "status", label: "الحالة" }, { key: "task_code", label: "الكود" }, { key: "last_update", label: "آخر تحديث" },
];

/** Builds the PostgREST query for the current filters (used for the table, the board and CSV export). */
function query(scope: TaskScope, f: TaskFilters, me: string, myDept: string | null, units: (id: string) => string[], select = "*", count = true) {
  let x = sb().from("tasks_v").select(select, count ? { count: "exact" } : undefined);
  if (scope.project_id) x = x.eq("project_id", scope.project_id);
  if (scope.program_id) x = x.eq("program_id", scope.program_id);
  if (scope.course_id) x = x.eq("course_id", scope.course_id);
  if (scope.parent_task_id) x = x.eq("parent_task_id", scope.parent_task_id);
  if (scope.development_initiative_id) x = x.eq("development_initiative_id", scope.development_initiative_id);
  if (f.status === "open") x = x.not("status", "in", "(completed,cancelled)");
  else if (f.status) x = x.eq("status", f.status);
  if (f.priority) x = x.eq("priority", f.priority);
  if (f.department) x = x.in("department_id", units(f.department));
  if (f.role) x = x.eq("responsible_role_id", f.role);
  if (f.assignee === "none") x = x.is("assignee_user_id", null);
  else if (f.assignee) x = x.eq("assignee_user_id", f.assignee);
  if (f.workstream) x = x.eq("workstream", f.workstream);
  if (f.project) x = x.eq("project_id", f.project);
  if (f.course) x = x.eq("course_id", f.course);
  if (f.from) x = x.gte("due_date", f.from);
  if (f.to) x = x.lte("due_date", f.to);
  if (f.overdue) x = x.eq("is_overdue", true);
  if (f.blocked) x = x.eq("status", "blocked");
  if (f.mine) x = x.eq("assignee_user_id", me);
  if (f.myDept && myDept) x = x.in("department_id", units(myDept));
  if (f.q.trim()) x = x.or(`title.ilike.${likeQ(f.q)},task_code.ilike.${likeQ(f.q)},next_action.ilike.${likeQ(f.q)}`);
  return x;
}

export function TaskTable({ scope = {}, initial, showContext = true, allowCreate = true, title }: { scope?: TaskScope; initial?: Partial<TaskFilters>; showContext?: boolean; allowCreate?: boolean; title?: string }) {
  const ops = useOps();
  const toast = useToast();
  const [f, setF] = useState<TaskFilters>({ ...EMPTY_FILTERS, ...initial });
  const [view, setView] = useState<View>("list");
  const [page, setPage] = useState(0);
  const [sort, setSort] = useState<{ key: keyof TaskV; asc: boolean }>({ key: "due_date", asc: true });
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [creating, setCreating] = useState(false);
  const [bulk, setBulk] = useState<null | "status" | "assign">(null);
  const { profile } = useAuth();
  const uid = profile?.id ?? "";
  const myDept = ops.people.find((p) => p.id === uid)?.department_id ?? null;
  const [month, setMonth] = useState(todayRiyadh().slice(0, 7));

  const list = useLoad<TaskV[]>(() => {
    let x = query(scope, f, uid, myDept, ops.units);
    if (view === "calendar") x = x.gte("due_date", `${month}-01`).lte("due_date", `${month}-31`).order("due_date").limit(500);
    else if (view === "board") x = x.order("due_date", { ascending: true, nullsFirst: false }).limit(300);
    else x = x.order(sort.key as string, { ascending: sort.asc, nullsFirst: false }).order("task_code").range(...range(page));
    return x as unknown as PromiseLike<{ data: TaskV[] | null; error: { message: string } | null; count: number | null }>;
  }, [JSON.stringify(scope), JSON.stringify(f), view, page, sort.key, sort.asc, month, uid, myDept]);

  const set = (patch: Partial<TaskFilters>) => { setF({ ...f, ...patch }); setPage(0); setSel(new Set()); };
  const rows = list.data ?? [];
  const allSel = rows.length > 0 && rows.every((r) => sel.has(r.id));

  const applyBulk = async (patch: Partial<Task>) => {
    const ids = [...sel];
    const { error, count } = await sb().from("tasks").update({ ...patch, status_reason: "تحديث جماعي" }, { count: "exact" }).in("id", ids);
    if (error) return toast(error.message, "err");
    toast(`تم تحديث ${count ?? ids.length} مهمة ✓`);
    setSel(new Set()); setBulk(null); void list.reload();
  };
  const exportCsv = async () => {
    const { data, error } = await query(scope, f, uid, myDept, ops.units, "task_code,title,workstream,project_code,course_code,department_name,responsible_role_name,assignee_name,status,priority,progress_percent,due_date,is_overdue,next_action,blocker_description", false)
      .order("due_date").limit(5000);
    if (error) return toast(error.message, "err");
    const head = ["الكود", "المهمة", "المسار", "المشروع", "الكورس", "القسم", "المسمى", "المسؤول", "الحالة", "الأولوية", "التقدم %", "الاستحقاق", "متأخرة", "الخطوة التالية", "العائق"];
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const lines = ((data ?? []) as unknown as Record<string, unknown>[]).map((r) => [r.task_code, r.title, WORKSTREAM[r.workstream as Task["workstream"]]?.label, r.project_code, r.course_code, r.department_name, r.responsible_role_name, r.assignee_name,
      TASK_STATUS[r.status as TaskStatus]?.label, PRIORITY[r.priority as Priority]?.label, r.progress_percent, r.due_date, r.is_overdue ? "نعم" : "", r.next_action, r.blocker_description].map(esc).join(","));
    const blob = new Blob(["﻿" + [head.map(esc).join(","), ...lines].join("\r\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob); a.download = `tasks-${todayRiyadh()}.csv`; a.click(); URL.revokeObjectURL(a.href);
    void sb().from("audit_log").insert({ entity: "tasks", action: "export:csv", details: { filters: f, scope, rows: lines.length } });
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {title && <h2 className="font-bold text-navy">{title}</h2>}
        <div className="ms-auto flex flex-wrap items-center gap-1">
          {([["list", List, "قائمة"], ["board", Columns3, "لوحة"], ["calendar", CalendarDays, "تقويم"]] as const).map(([k, I, l]) => (
            <button key={k} onClick={() => setView(k)} className={`btn-sm rounded-xl px-2.5 ${view === k ? "bg-navy text-white" : "btn-ghost"}`} aria-pressed={view === k}><I className="h-4 w-4" /> {l}</button>
          ))}
          <SavedViews page="tasks" value={f} onApply={(v) => { setF(v); setPage(0); }} />
          {ops.can("reports.export") && <button className="btn-ghost btn-sm" onClick={exportCsv}><Download className="h-4 w-4" /> CSV</button>}
          {allowCreate && ops.can("tasks.create") && <button className="btn-primary btn-sm" onClick={() => setCreating(true)}><Plus className="h-4 w-4" /> مهمة</button>}
        </div>
      </div>

      <div className="card grid gap-2 p-3 sm:grid-cols-2 lg:grid-cols-4">
        <SearchBox value={f.q} onChange={(q) => set({ q })} placeholder="بحث بالعنوان أو الكود" />
        <select className="input" value={f.status} onChange={(e) => set({ status: e.target.value })} aria-label="الحالة">
          <option value="open">كل المفتوحة</option><option value="">كل الحالات</option>
          {(Object.keys(TASK_STATUS) as TaskStatus[]).map((k) => <option key={k} value={k}>{TASK_STATUS[k].label}</option>)}
        </select>
        <Pick value={f.department} onChange={(v) => set({ department: v ?? "", role: "" })} options={ops.deptOptions(f.department)} empty="كل الأقسام" />
        <Pick value={f.role} onChange={(v) => set({ role: v ?? "" })} options={ops.titles.filter((t) => t.is_active && (!f.department || ops.units(f.department).includes(t.department_id))).map((t) => ({ id: t.id, label: t.name_ar }))} empty="كل المسميات" />
        <select className="input" value={f.assignee} onChange={(e) => set({ assignee: e.target.value })} aria-label="المسؤول">
          <option value="">كل المسؤولين</option><option value="none">غير معيّن</option>
          {ops.people.filter((p) => p.ops_role_id || p.role === "admin").map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
        </select>
        <select className="input" value={f.priority} onChange={(e) => set({ priority: e.target.value })} aria-label="الأولوية">
          <option value="">كل الأولويات</option>{(Object.keys(PRIORITY) as Priority[]).map((k) => <option key={k} value={k}>{PRIORITY[k].label}</option>)}
        </select>
        {showContext && (
          <select className="input" value={f.workstream} onChange={(e) => set({ workstream: e.target.value })} aria-label="المسار">
            <option value="">كل المسارات</option>{(Object.keys(WORKSTREAM) as Task["workstream"][]).map((k) => <option key={k} value={k}>{WORKSTREAM[k].label}</option>)}
          </select>
        )}
        <div className="grid grid-cols-2 gap-2">
          <input type="date" className="input" value={f.from} onChange={(e) => set({ from: e.target.value })} aria-label="استحقاق من" title="استحقاق من" />
          <input type="date" className="input" value={f.to} onChange={(e) => set({ to: e.target.value })} aria-label="استحقاق إلى" title="استحقاق إلى" />
        </div>
        <div className="flex flex-wrap items-center gap-3 text-sm sm:col-span-2 lg:col-span-4">
          <label className="flex items-center gap-1.5"><input type="checkbox" checked={f.mine} onChange={(e) => set({ mine: e.target.checked })} /> مهامي</label>
          {myDept && <label className="flex items-center gap-1.5"><input type="checkbox" checked={f.myDept} onChange={(e) => set({ myDept: e.target.checked })} /> مهام قسمي</label>}
          <label className="flex items-center gap-1.5"><input type="checkbox" checked={f.overdue} onChange={(e) => set({ overdue: e.target.checked })} /> المتأخرة</label>
          <label className="flex items-center gap-1.5"><input type="checkbox" checked={f.blocked} onChange={(e) => set({ blocked: e.target.checked })} /> المتوقفة</label>
          {view === "list" && (
            <span className="ms-auto flex items-center gap-1 text-xs text-muted"><ArrowDownUp className="h-3.5 w-3.5" />
              <select className="input h-8 py-0 text-xs" value={sort.key as string} onChange={(e) => setSort({ ...sort, key: e.target.value as keyof TaskV })}>{SORTS.map((s) => <option key={s.key as string} value={s.key as string}>{s.label}</option>)}</select>
              <button className="btn-ghost btn-sm" onClick={() => setSort({ ...sort, asc: !sort.asc })}>{sort.asc ? "تصاعدي" : "تنازلي"}</button>
            </span>
          )}
          <button className="btn-ghost btn-sm" onClick={() => { setF({ ...EMPTY_FILTERS, ...initial }); setPage(0); }}>مسح</button>
        </div>
      </div>

      {sel.size > 0 && (
        <div className="card flex flex-wrap items-center gap-2 border-2 border-navy/30 p-3 text-sm">
          <b>{sel.size} محددة</b>
          {(ops.can("tasks.edit_all") || ops.can("tasks.edit_department")) && <button className="btn-ghost btn-sm" onClick={() => setBulk("status")}>تغيير الحالة</button>}
          {ops.can("tasks.assign") && <button className="btn-ghost btn-sm" onClick={() => setBulk("assign")}>إسناد</button>}
          <button className="btn-ghost btn-sm ms-auto" onClick={() => setSel(new Set())}>إلغاء التحديد</button>
        </div>
      )}

      {list.error && <div className="card p-3 text-sm text-danger">{list.error}</div>}
      {list.loading && !list.data ? <Spinner /> : !rows.length ? (
        <Empty title="لا توجد مهام بهذه الفلاتر" hint={scope.course_id ? "ولّد مهام القالب القياسي من أعلى صفحة الكورس، أو أضف مهمة." : undefined} />
      ) : view === "list" ? (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[900px] text-sm">
            <thead className="bg-sand/60 text-xs text-ink/70">
              <tr>
                <th className="w-8 p-2"><input type="checkbox" aria-label="تحديد الكل" checked={allSel} onChange={(e) => setSel(e.target.checked ? new Set(rows.map((r) => r.id)) : new Set())} /></th>
                <th className="p-2 text-start">المهمة</th>{showContext && <th className="p-2 text-start">يتبع</th>}<th className="p-2 text-start">المسؤول</th>
                <th className="p-2">الحالة</th><th className="p-2">الأولوية</th><th className="w-32 p-2">التقدم</th><th className="p-2">الاستحقاق</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-sand">
              {rows.map((t) => (
                <tr key={t.id} className={t.is_overdue ? "bg-danger/5" : ""}>
                  <td className="p-2"><input type="checkbox" aria-label={`تحديد ${t.task_code}`} checked={sel.has(t.id)} onChange={(e) => { const n = new Set(sel); if (e.target.checked) n.add(t.id); else n.delete(t.id); setSel(n); }} /></td>
                  <td className="p-2">
                    <Link href={`/ops/task?id=${t.id}`} className="font-semibold hover:text-navy hover:underline">{t.title}</Link>
                    <div className="text-[11px] text-muted"><span dir="ltr">{t.task_code}</span>{t.is_safety_critical && <span className="ms-1 text-danger">· سلامة</span>}{t.next_action && <> · التالي: {t.next_action}</>}</div>
                    {t.status === "blocked" && t.blocker_description && <div className="text-[11px] text-danger"><AlertTriangle className="me-0.5 inline h-3 w-3" />{t.blocker_description}</div>}
                  </td>
                  {showContext && <td className="p-2 text-xs">{t.project_code ? <><span dir="ltr">{t.project_code}</span>{t.course_code && <> · <span dir="ltr">{t.course_code}</span></>}<div className="text-muted">{t.course_name ?? t.project_name}</div></> : <Badge tone={WORKSTREAM[t.workstream].tone}>{WORKSTREAM[t.workstream].label}</Badge>}</td>}
                  <td className="p-2 text-xs"><div>{t.department_name ?? "—"}</div><div className="text-muted">{t.responsible_role_name ?? ""}{t.assignee_name ? ` · ${t.assignee_name}` : " · غير معيّن"}</div></td>
                  <td className="p-2 text-center"><Pill map={TASK_STATUS} value={t.status} /></td>
                  <td className="p-2 text-center"><Pill map={PRIORITY} value={t.priority} /></td>
                  <td className="p-2"><Progress value={t.progress_percent} /></td>
                  <td className={`p-2 text-center text-xs ${t.is_overdue ? "font-bold text-danger" : ""}`}>{fmtD(t.due_date)}{t.is_overdue && <div>متأخرة</div>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pager page={page} count={list.count} onPage={setPage} />
        </div>
      ) : view === "board" ? (
        <Board rows={rows} onMove={async (id, status) => {
          const t = rows.find((r) => r.id === id);
          if (status === "blocked") { const why = prompt("سبب التوقف؟"); if (!why) return; await move(id, { status, blocker_description: why }); }
          else await move(id, { status });
          if (t) void list.reload();
        }} />
      ) : (
        <Calendar rows={rows} month={month} setMonth={setMonth} />
      )}
      {view !== "list" && list.count != null && list.count > rows.length && <p className="text-xs text-muted">يُعرض أول {rows.length} من {list.count}. ضيّق الفلاتر لرؤية الباقي.</p>}

      {creating && <TaskForm value={{ ...scope, ...(scope.development_initiative_id ? { workstream: "internal_development" as const } : {}) }} onClose={() => setCreating(false)} onSaved={() => { setCreating(false); void list.reload(); }} />}
      <Modal open={!!bulk} onClose={() => setBulk(null)} title={bulk === "status" ? `تغيير حالة ${sel.size} مهمة` : `إسناد ${sel.size} مهمة`}>
        {bulk === "status" ? <BulkStatus onApply={applyBulk} /> : bulk === "assign" ? <BulkAssign onApply={applyBulk} /> : null}
      </Modal>
    </div>
  );

  async function move(id: string, patch: Partial<Task>) {
    const { error } = await sb().from("tasks").update({ ...patch, status_reason: "نقل في اللوحة" }).eq("id", id);
    if (error) toast(error.message, "err");
  }
}

function Board({ rows, onMove }: { rows: TaskV[]; onMove: (id: string, s: TaskStatus) => void }) {
  const cols: TaskStatus[] = ["not_started", "planned", "in_progress", "waiting", "blocked", "completed"];
  const [drag, setDrag] = useState<string | null>(null);
  return (
    <div className="flex gap-3 overflow-x-auto pb-2">
      {cols.map((c) => (
        <div key={c} className="w-64 shrink-0 rounded-2xl bg-sand-light/70 p-2" onDragOver={(e) => e.preventDefault()} onDrop={() => { if (drag) onMove(drag, c); setDrag(null); }}>
          <div className="mb-2 flex items-center justify-between px-1 text-xs font-bold"><Pill map={TASK_STATUS} value={c} /><span className="text-muted">{rows.filter((r) => r.status === c).length}</span></div>
          <div className="space-y-2">
            {rows.filter((r) => r.status === c).map((t) => (
              <div key={t.id} draggable onDragStart={() => setDrag(t.id)} className={`card cursor-grab p-2.5 text-xs ${t.is_overdue ? "ring-1 ring-danger/50" : ""}`}>
                <Link href={`/ops/task?id=${t.id}`} className="text-sm font-semibold hover:underline">{t.title}</Link>
                <div className="mt-1 text-muted">{t.department_name} {t.assignee_name ? `· ${t.assignee_name}` : ""}</div>
                <div className="mt-1 flex items-center justify-between"><Pill map={PRIORITY} value={t.priority} /><span className={t.is_overdue ? "font-bold text-danger" : "text-muted"}>{fmtD(t.due_date)}</span></div>
                <select className="input mt-2 h-8 py-0 text-xs" value={t.status} onChange={(e) => onMove(t.id, e.target.value as TaskStatus)} aria-label="نقل إلى">
                  {cols.concat("cancelled").map((s) => <option key={s} value={s}>{TASK_STATUS[s].label}</option>)}
                </select>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function Calendar({ rows, month, setMonth }: { rows: TaskV[]; month: string; setMonth: (m: string) => void }) {
  const [y, m] = month.split("-").map(Number);
  const first = new Date(Date.UTC(y, m - 1, 1));
  const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const lead = (first.getUTCDay() + 1) % 7; // week starts Saturday
  const shift = (d: number) => { const t = new Date(Date.UTC(y, m - 1 + d, 1)); setMonth(t.toISOString().slice(0, 7)); };
  const today = todayRiyadh();
  return (
    <div className="card p-3">
      <div className="mb-2 flex items-center justify-between">
        <button className="btn-ghost btn-sm" onClick={() => shift(-1)}>السابق</button>
        <b>{first.toLocaleDateString("ar-SA-u-ca-gregory-nu-latn", { month: "long", year: "numeric", timeZone: "UTC" })}</b>
        <button className="btn-ghost btn-sm" onClick={() => shift(1)}>التالي</button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-[11px] text-muted">{["السبت", "الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة"].map((d) => <div key={d}>{d}</div>)}</div>
      <div className="mt-1 grid grid-cols-7 gap-1">
        {Array.from({ length: lead }, (_, i) => <div key={"e" + i} />)}
        {Array.from({ length: days }, (_, i) => {
          const d = `${month}-${String(i + 1).padStart(2, "0")}`;
          const ts = rows.filter((r) => r.due_date === d);
          return (
            <div key={d} className={`min-h-[84px] rounded-lg border p-1 text-start ${d === today ? "border-navy" : "border-sand"}`}>
              <div className="text-[11px] font-bold">{i + 1}</div>
              {ts.slice(0, 3).map((t) => <Link key={t.id} href={`/ops/task?id=${t.id}`} className={`mt-0.5 block truncate rounded px-1 text-[10px] ${t.is_overdue ? "bg-danger/10 text-danger" : t.status === "completed" ? "bg-forest/10 text-forest" : "bg-navy/10 text-navy"}`} title={t.title}>{t.title}</Link>)}
              {ts.length > 3 && <div className="text-[10px] text-muted">+{ts.length - 3}</div>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function BulkStatus({ onApply }: { onApply: (p: Partial<Task>) => Promise<void> }) {
  const [s, setS] = useState<TaskStatus>("in_progress");
  const [why, setWhy] = useState("");
  return (
    <div className="grid gap-3">
      <Field label="الحالة الجديدة"><select className="input" value={s} onChange={(e) => setS(e.target.value as TaskStatus)}>{(Object.keys(TASK_STATUS) as TaskStatus[]).map((k) => <option key={k} value={k}>{TASK_STATUS[k].label}</option>)}</select></Field>
      {s === "blocked" && <Field label="سبب التوقف"><input className="input" value={why} onChange={(e) => setWhy(e.target.value)} /></Field>}
      <p className="text-xs text-muted">سيُسجَّل التغيير في تاريخ كل مهمة.</p>
      <button className="btn-primary" disabled={s === "blocked" && !why.trim()} onClick={() => onApply(s === "blocked" ? { status: s, blocker_description: why } : { status: s })}>تأكيد التغيير</button>
    </div>
  );
}
function BulkAssign({ onApply }: { onApply: (p: Partial<Task>) => Promise<void> }) {
  const ops = useOps();
  const [dept, setDept] = useState<string | null>(null);
  const [role, setRole] = useState<string | null>(null);
  const [user, setUser] = useState<string | null>(null);
  return (
    <div className="grid gap-3">
      <Field label="القسم"><Pick value={dept} onChange={(v) => { setDept(v); setRole(null); }} options={ops.deptOptions(dept)} empty="— بدون تغيير —" /></Field>
      <Field label="المسمى"><Pick value={role} onChange={setRole} options={ops.titles.filter((t) => !dept || t.department_id === dept).map((t) => ({ id: t.id, label: t.name_ar }))} empty="— بدون تغيير —" /></Field>
      <Field label="الشخص"><Pick value={user} onChange={setUser} options={ops.people.filter((p) => p.active && p.ops_role_id).map((p) => ({ id: p.id, label: p.full_name }))} empty="— بدون تغيير —" /></Field>
      <button className="btn-primary" disabled={!dept && !role && !user} onClick={() => onApply({ ...(dept ? { department_id: dept } : {}), ...(role ? { responsible_role_id: role } : {}), ...(user ? { assignee_user_id: user } : {}) })}>تأكيد الإسناد</button>
    </div>
  );
}
