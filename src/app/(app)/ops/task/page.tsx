"use client";
import { Attachments } from "@/components/ops/Attachments";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckSquare, Plus, ShieldAlert, Square, Trash2 } from "lucide-react";
import { sb } from "@/lib/supabase";
import { useAuth } from "@/lib/auth";
import { useQueryParam } from "@/lib/hooks";
import { useLoad, useOps } from "@/lib/ops/data";
import type { ChecklistItem, RaciType, TaskAssignment, TaskComment, TaskDependency, TaskHistory, TaskStatus, TaskV } from "@/lib/ops/types";
import { HISTORY_FIELDS, PHASES, PRIORITY, RACI, TASK_STATUS, WORKSTREAM } from "@/lib/ops/labels";
import { Field, PageHeader, useToast } from "@/components/ui";
import { Spinner } from "@/components/brand";
import { Confirm, Crumbs, Empty, Pick, Pill, Progress, Tabs, fmtD, fmtDT } from "@/components/ops/ui";
import { TaskForm } from "@/components/ops/forms";

type Dep = TaskDependency & { pred: { id: string; task_code: string; title: string; status: TaskStatus } | null };

export default function TaskPage() {
  const id = useQueryParam("id");
  const ops = useOps();
  const toast = useToast();
  const router = useRouter();
  const { profile } = useAuth();
  const me = profile?.id ?? "";
  const [tab, setTab] = useState<"checklist" | "comments" | "history" | "deps" | "subtasks" | "raci" | "files">("checklist");
  const [editing, setEditing] = useState(false);
  const t = useLoad<TaskV>(() => sb().from("tasks_v").select("*").eq("id", id!).single(), [id]);
  const canUpd = useLoad<boolean>(() => sb().rpc("can_update_task", { t: id! }), [id]);
  if (!id) return null;
  if (t.error) return <Empty title="المهمة غير متاحة" hint="قد لا تملك صلاحية عرضها، أو حُذفت." />;
  if (!t.data) return <Spinner />;
  const x = t.data;
  const can = !!canUpd.data;
  const reload = () => { void t.reload(); void canUpd.reload(); };
  const canEdit = ops.can("tasks.edit_all") || (ops.can("tasks.edit_department") && x.department_id === ops.people.find((p) => p.id === me)?.department_id) || ops.can("tasks.assign");
  const decide = async (approval_status: "approved" | "rejected") => {
    const reason = approval_status === "rejected" ? prompt("سبب الرفض (إلزامي)") : "اعتماد";
    if (!reason?.trim()) return;
    const { error } = await sb().from("tasks").update({ approval_status, status_reason: reason }).eq("id", x.id);
    if (error) return toast(error.message, "err");
    toast(approval_status === "approved" ? "تم الاعتماد ✓" : "أُعيدت المهمة للتنفيذ"); reload();
  };
  const del = async () => {
    const { error } = await sb().from("tasks").update({ deleted_at: new Date().toISOString(), status_reason: "حذف" }).eq("id", x.id);
    if (error) return toast(error.message, "err");
    toast("حُذفت المهمة"); router.push("/ops/tasks");
  };
  return (
    <div className="space-y-4">
      <Crumbs items={[{ label: "التشغيل", href: "/ops" }, { label: "مركز المهام", href: "/ops/tasks" }, ...(x.project_id ? [{ label: x.project_code!, href: `/ops/project?id=${x.project_id}` }] : []), ...(x.course_id ? [{ label: x.course_code!, href: `/ops/course?id=${x.course_id}` }] : []), { label: x.task_code }]} />
      <PageHeader title={x.title} subtitle={`${x.task_code} · ${WORKSTREAM[x.workstream].label}${x.phase ? ` · ${PHASES[x.phase] ?? x.phase}` : ""}`}
        actions={<div className="flex flex-wrap gap-2">
          {canEdit && <button className="btn-ghost btn-sm" onClick={() => setEditing(true)}>تعديل</button>}
          {ops.can("tasks.delete") && <Confirm label="حذف" message="حذف المهمة؟ تبقى في سجل التدقيق." onConfirm={del} className="btn-ghost btn-sm text-danger" />}
        </div>} />
      <div className="flex flex-wrap items-center gap-2">
        <Pill map={TASK_STATUS} value={x.status} /><Pill map={PRIORITY} value={x.priority} />
        {x.is_overdue && <span className="inline-flex items-center gap-1 rounded-full bg-danger/10 px-2 py-0.5 text-xs font-bold text-danger"><AlertTriangle className="h-3 w-3" /> متأخرة</span>}
        {x.is_safety_critical && <span className="inline-flex items-center gap-1 rounded-full bg-desert/15 px-2 py-0.5 text-xs font-bold text-desert"><ShieldAlert className="h-3 w-3" /> سلامة حرجة</span>}
        {x.requires_approval && <span className="text-xs text-muted">الاعتماد: {{ not_required: "—", pending: "بانتظار الاعتماد", approved: "معتمدة", rejected: "مرفوضة" }[x.approval_status]}</span>}
      </div>
      {x.requires_approval && x.approval_status === "pending" && ops.can("tasks.approve") && x.assignee_user_id !== me && (
        <div className="card flex flex-wrap items-center gap-2 border-navy/30 p-3 text-sm">
          <b>هذه المهمة أُنجزت وتنتظر اعتمادك.</b>
          <button className="btn-primary btn-sm ms-auto" onClick={() => decide("approved")}>اعتماد</button>
          <button className="btn-ghost btn-sm text-danger" onClick={() => decide("rejected")}>رفض وإعادة</button>
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="card grid gap-3 p-4 text-sm sm:grid-cols-2 lg:col-span-2">
          <I k="المشروع" v={x.project_name} href={x.project_id ? `/ops/project?id=${x.project_id}` : undefined} />
          <I k="الكورس" v={x.course_name} href={x.course_id ? `/ops/course?id=${x.course_id}` : undefined} />
          <I k="القسم" v={x.department_name} /><I k="المسمى المسؤول" v={x.responsible_role_name} />
          <I k="الشخص المسؤول" v={x.assignee_name ?? "غير معيّن"} /><I k="المراجع" v={x.reviewer_role_id ? ops.title(x.reviewer_role_id) : null} />
          <I k="البداية" v={fmtD(x.start_date)} /><I k="الاستحقاق" v={fmtD(x.due_date)} />
          <I k="الوزن" v={String(x.weight)} /><I k="آخر تحديث" v={fmtDT(x.last_update)} />
          {x.completed_at && <I k="اكتملت" v={fmtDT(x.completed_at)} />}
          {x.parent_task_id && <I k="المهمة الأم" v="عرض" href={`/ops/task?id=${x.parent_task_id}`} />}
          <div className="sm:col-span-2"><I k="الوصف" v={x.description} /></div>
          <div className="sm:col-span-2"><div className="mb-1 text-xs text-muted">التقدم</div><Progress value={x.progress_percent} /></div>
          {x.next_action && <div className="sm:col-span-2"><I k="الخطوة التالية" v={x.next_action} /></div>}
          {x.blocker_description && <div className="rounded-xl bg-danger/5 p-2 sm:col-span-2"><I k="العائق" v={x.blocker_description} /></div>}
        </div>
        {can ? <UpdatePanel t={x} onDone={reload} /> : <div className="card p-4 text-sm text-muted">لا تملك صلاحية تحديث هذه المهمة. يمكنك المتابعة والتعليق.</div>}
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ key: "checklist", label: "قائمة التحقق" }, { key: "comments", label: "التعليقات" }, { key: "history", label: "السجل" }, { key: "deps", label: "الاعتماديات" }, { key: "subtasks", label: "المهام الفرعية" }, { key: "files", label: "المرفقات" }, { key: "raci", label: "RACI" }]} />
      {tab === "checklist" && <Checklist taskId={x.id} can={can} />}
      {tab === "comments" && <Comments taskId={x.id} me={me} />}
      {tab === "history" && <History taskId={x.id} />}
      {tab === "deps" && <Deps t={x} can={can || ops.can("tasks.edit_all")} />}
      {tab === "subtasks" && <Subtasks t={x} />}
      {tab === "files" && <Attachments entity="task" id={x.id} />}
      {tab === "raci" && <Raci taskId={x.id} can={ops.can("tasks.assign") || ops.can("tasks.edit_all")} />}
      {editing && <TaskForm value={x} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); reload(); }} />}
    </div>
  );
}

function I({ k, v, href }: { k: string; v: string | null | undefined; href?: string }) {
  return <div><div className="text-xs text-muted">{k}</div>{href && v ? <Link className="font-semibold text-navy hover:underline" href={href}>{v}</Link> : <div className="whitespace-pre-wrap">{v || "—"}</div>}</div>;
}

function UpdatePanel({ t, onDone }: { t: TaskV; onDone: () => void }) {
  const toast = useToast();
  const [status, setStatus] = useState<TaskStatus>(t.status);
  const [progress, setProgress] = useState(t.progress_percent);
  const [reason, setReason] = useState("");
  const [next, setNext] = useState(t.next_action ?? "");
  const [blocker, setBlocker] = useState(t.blocker_description ?? "");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (status === "blocked" && !blocker.trim()) return toast("اذكر سبب التعطل", "warn");
    if (status !== t.status && ["blocked", "cancelled", "waiting"].includes(status) && !reason.trim()) return toast("اذكر سبب تغيير الحالة", "warn");
    setBusy(true);
    const { error } = await sb().from("tasks").update({
      status, progress_percent: status === "completed" ? 100 : progress, next_action: next.trim() || null,
      blocker_description: status === "blocked" ? blocker.trim() : t.status === "blocked" ? null : blocker.trim() || null,
      status_reason: reason.trim() || null,
    }).eq("id", t.id);
    setBusy(false);
    if (error) return toast(error.message, "err");
    setReason(""); toast("تم تحديث المهمة ✓"); onDone();
  };
  return (
    <div className="card space-y-3 p-4">
      <h3 className="text-sm font-bold">تحديث المهمة</h3>
      <Field label="الحالة"><select className="input" value={status} onChange={(e) => setStatus(e.target.value as TaskStatus)}>{(Object.keys(TASK_STATUS) as TaskStatus[]).map((k) => <option key={k} value={k}>{TASK_STATUS[k].label}</option>)}</select></Field>
      <Field label={`التقدم: ${status === "completed" ? 100 : progress}%`}><input type="range" min={0} max={100} step={5} value={status === "completed" ? 100 : progress} disabled={status === "completed"} onChange={(e) => setProgress(Number(e.target.value))} className="w-full" /></Field>
      {status === "blocked" && <Field label="سبب التعطل (إلزامي)"><textarea className="input" value={blocker} onChange={(e) => setBlocker(e.target.value)} /></Field>}
      <Field label="الخطوة التالية"><input className="input" value={next} onChange={(e) => setNext(e.target.value)} /></Field>
      <Field label="ملاحظة / سبب التغيير"><input className="input" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="يُحفظ في سجل المهمة" /></Field>
      <button className="btn-primary w-full" disabled={busy} onClick={save}>حفظ التحديث</button>
    </div>
  );
}

function Checklist({ taskId, can }: { taskId: string; can: boolean }) {
  const toast = useToast();
  const ops = useOps();
  const [title, setTitle] = useState("");
  const l = useLoad<ChecklistItem[]>(() => sb().from("task_checklist_items").select("*").eq("task_id", taskId).order("sort_order").order("id"), [taskId]);
  const run = async (p: PromiseLike<{ error: { message: string } | null }>) => { const { error } = await p; if (error) toast(error.message, "err"); void l.reload(); };
  if (!l.data) return <Spinner />;
  const done = l.data.filter((c) => c.is_completed).length;
  return (
    <div className="card p-4">
      <div className="mb-2 text-xs text-muted">{done} من {l.data.length} مكتمل</div>
      {!l.data.length && <p className="text-sm text-muted">لا توجد بنود.</p>}
      <ul className="space-y-1">
        {l.data.map((c) => (
          <li key={c.id} className="flex items-center gap-2 text-sm">
            <button disabled={!can} onClick={() => run(sb().from("task_checklist_items").update({ is_completed: !c.is_completed }).eq("id", c.id))} aria-label={c.is_completed ? "إلغاء الإكمال" : "إكمال"}>
              {c.is_completed ? <CheckSquare className="h-5 w-5 text-forest" /> : <Square className="h-5 w-5 text-muted" />}
            </button>
            <span className={c.is_completed ? "text-muted line-through" : ""}>{c.title}</span>
            {c.completed_at && <span className="text-[11px] text-muted">{ops.person(c.completed_by)} · {fmtDT(c.completed_at)}</span>}
            {can && <button className="ms-auto text-muted hover:text-danger" onClick={() => run(sb().from("task_checklist_items").delete().eq("id", c.id))} aria-label="حذف"><Trash2 className="h-4 w-4" /></button>}
          </li>
        ))}
      </ul>
      {can && (
        <form className="mt-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (!title.trim()) return; void run(sb().from("task_checklist_items").insert({ task_id: taskId, title: title.trim(), sort_order: (l.data?.length ?? 0) + 1 })); setTitle(""); }}>
          <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="بند جديد" /><button className="btn-ghost btn-sm"><Plus className="h-4 w-4" /></button>
        </form>
      )}
    </div>
  );
}

function Comments({ taskId, me }: { taskId: string; me: string }) {
  const toast = useToast();
  const ops = useOps();
  const [text, setText] = useState("");
  const l = useLoad<TaskComment[]>(() => sb().from("task_comments").select("*").eq("task_id", taskId).order("created_at"), [taskId]);
  const send = async () => {
    if (!text.trim()) return;
    const { error } = await sb().from("task_comments").insert({ task_id: taskId, user_id: me, comment: text.trim() });
    if (error) return toast(error.message, "err");
    setText(""); void l.reload();
  };
  if (!l.data) return <Spinner />;
  return (
    <div className="card space-y-3 p-4">
      {!l.data.length && <p className="text-sm text-muted">لا توجد تعليقات.</p>}
      {l.data.map((c) => (
        <div key={c.id} className="rounded-xl bg-sand-light/60 p-2 text-sm">
          <div className="text-[11px] text-muted">{ops.person(c.user_id)} · {fmtDT(c.created_at)}</div>
          <div className="whitespace-pre-wrap">{c.comment}</div>
        </div>
      ))}
      <div className="flex gap-2"><textarea className="input" rows={2} value={text} onChange={(e) => setText(e.target.value)} placeholder="اكتب تعليقًا…" /><button className="btn-primary btn-sm self-end" onClick={send}>إرسال</button></div>
    </div>
  );
}

function History({ taskId }: { taskId: string }) {
  const ops = useOps();
  const l = useLoad<TaskHistory[]>(() => sb().from("task_history").select("*").eq("task_id", taskId).order("changed_at", { ascending: false }), [taskId]);
  if (!l.data) return <Spinner />;
  const val = (f: string, v: string | null) => {
    if (v == null || v === "") return "—";
    if (f === "status" || f === "created") return TASK_STATUS[v as TaskStatus]?.label ?? v;
    if (f === "priority") return PRIORITY[v as keyof typeof PRIORITY]?.label ?? v;
    if (f === "department_id") return ops.dept(v);
    if (f === "responsible_role_id") return ops.title(v);
    if (f === "assignee_user_id") return ops.person(v);
    if (f === "progress_percent") return `${v}%`;
    return v;
  };
  return (
    <div className="card p-4">
      <ul className="space-y-2 text-sm">
        {l.data.map((h) => (
          <li key={h.id} className="border-b border-sand pb-2">
            <b>{HISTORY_FIELDS[h.field] ?? h.field}</b>: {h.field === "created" ? val("created", h.new_value) : <>{val(h.field, h.old_value)} ← {val(h.field, h.new_value)}</>}
            {h.reason && <span className="text-muted"> · {h.reason}</span>}
            <div className="text-[11px] text-muted">{fmtDT(h.changed_at)} · {ops.person(h.changed_by)}</div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Deps({ t, can }: { t: TaskV; can: boolean }) {
  const toast = useToast();
  const [pick, setPick] = useState<string | null>(null);
  const l = useLoad<Dep[]>(() => sb().from("task_dependencies").select("*, pred:tasks!task_dependencies_predecessor_task_id_fkey(id,task_code,title,status)").eq("successor_task_id", t.id), [t.id]);
  const after = useLoad<Dep[]>(() => sb().from("task_dependencies").select("*, pred:tasks!task_dependencies_successor_task_id_fkey(id,task_code,title,status)").eq("predecessor_task_id", t.id), [t.id]);
  const options = useLoad<{ id: string; task_code: string; title: string }[]>(() => {
    let q = sb().from("tasks").select("id,task_code,title").neq("id", t.id).is("deleted_at", null).order("task_code").limit(300);
    q = t.course_id ? q.eq("course_id", t.course_id) : t.project_id ? q.eq("project_id", t.project_id) : q.eq("workstream", t.workstream);
    return q;
  }, [t.id]);
  const add = async () => {
    if (!pick) return;
    const { error } = await sb().from("task_dependencies").insert({ predecessor_task_id: pick, successor_task_id: t.id });
    if (error) return toast(error.message.includes("duplicate") ? "الاعتمادية موجودة" : error.message, "err");
    setPick(null); void l.reload();
  };
  const rm = async (id: string) => { const { error } = await sb().from("task_dependencies").delete().eq("id", id); if (error) toast(error.message, "err"); void l.reload(); };
  if (!l.data) return <Spinner />;
  const open = l.data.filter((d) => d.pred && !["completed", "cancelled"].includes(d.pred.status));
  return (
    <div className="grid gap-4 md:grid-cols-2">
      <div className="card p-4">
        <h3 className="mb-2 text-sm font-bold">تعتمد على</h3>
        {open.length > 0 && <p className="mb-2 rounded-lg bg-desert/10 p-2 text-xs">{open.length} مهمة سابقة لم تكتمل بعد.</p>}
        {!l.data.length && <p className="text-sm text-muted">لا توجد.</p>}
        {l.data.map((d) => d.pred && (
          <div key={d.id} className="flex items-center gap-2 py-1 text-sm">
            <Link href={`/ops/task?id=${d.pred.id}`} className="hover:underline">{d.pred.title}</Link><span className="text-[11px] text-muted" dir="ltr">{d.pred.task_code}</span>
            <Pill map={TASK_STATUS} value={d.pred.status} />
            {can && <button className="ms-auto text-muted hover:text-danger" onClick={() => rm(d.id)} aria-label="إزالة"><Trash2 className="h-4 w-4" /></button>}
          </div>
        ))}
        {can && <div className="mt-3 flex gap-2"><Pick value={pick} onChange={setPick} options={(options.data ?? []).map((o) => ({ id: o.id, label: `${o.task_code} · ${o.title}` }))} empty="اختر مهمة سابقة" /><button className="btn-ghost btn-sm" onClick={add}><Plus className="h-4 w-4" /></button></div>}
      </div>
      <div className="card p-4">
        <h3 className="mb-2 text-sm font-bold">مهام تنتظر هذه المهمة</h3>
        {!after.data?.length ? <p className="text-sm text-muted">لا توجد.</p> : after.data.map((d) => d.pred && (
          <div key={d.id} className="flex items-center gap-2 py-1 text-sm"><Link href={`/ops/task?id=${d.pred.id}`} className="hover:underline">{d.pred.title}</Link><Pill map={TASK_STATUS} value={d.pred.status} /></div>
        ))}
      </div>
    </div>
  );
}

function Subtasks({ t }: { t: TaskV }) {
  const ops = useOps();
  const [adding, setAdding] = useState(false);
  const l = useLoad<TaskV[]>(() => sb().from("tasks_v").select("*").eq("parent_task_id", t.id).order("due_date", { nullsFirst: false }), [t.id]);
  if (!l.data) return <Spinner />;
  return (
    <div className="card p-4">
      {ops.can("tasks.create") && <div className="mb-2 flex justify-end"><button className="btn-ghost btn-sm" onClick={() => setAdding(true)}><Plus className="h-4 w-4" /> مهمة فرعية</button></div>}
      {!l.data.length ? <p className="text-sm text-muted">لا توجد مهام فرعية.</p> : l.data.map((s) => (
        <Link key={s.id} href={`/ops/task?id=${s.id}`} className="flex items-center gap-2 border-b border-sand py-2 text-sm hover:bg-sand-light/50">
          <span className="font-semibold">{s.title}</span><span className="text-[11px] text-muted">{s.assignee_name ?? s.responsible_role_name ?? ""} · {fmtD(s.due_date)}</span>
          <span className="ms-auto"><Pill map={TASK_STATUS} value={s.status} /></span>
        </Link>
      ))}
      {adding && <TaskForm value={{ parent_task_id: t.id, workstream: t.workstream, project_id: t.project_id, program_id: t.program_id, course_id: t.course_id, department_id: t.department_id, development_initiative_id: t.development_initiative_id }}
        onClose={() => setAdding(false)} onSaved={() => { setAdding(false); void l.reload(); }} />}
    </div>
  );
}

function Raci({ taskId, can }: { taskId: string; can: boolean }) {
  const ops = useOps();
  const toast = useToast();
  const [f, setF] = useState<{ type: RaciType; role: string | null; user: string | null }>({ type: "consulted", role: null, user: null });
  const l = useLoad<TaskAssignment[]>(() => sb().from("task_assignments").select("*").eq("task_id", taskId).neq("status", "removed").order("assignment_type"), [taskId]);
  const add = async () => {
    if (!f.role && !f.user) return toast("اختر مسمى أو شخصًا", "warn");
    const role = f.role ? ops.titles.find((x) => x.id === f.role) : null;
    const { error } = await sb().from("task_assignments").insert({ task_id: taskId, assignment_type: f.type, responsible_role_id: f.role, assigned_user_id: f.user, department_id: role?.department_id ?? null });
    if (error) return toast(error.message.includes("task_one_accountable") ? "يوجد مساءل واحد فقط لكل مهمة — غيّره من تعديل المهمة" : error.message, "err");
    void l.reload();
  };
  const rm = async (id: string) => { const { error } = await sb().from("task_assignments").update({ status: "removed" }).eq("id", id); if (error) toast(error.message, "err"); void l.reload(); };
  if (!l.data) return <Spinner />;
  return (
    <div className="card p-4">
      <p className="mb-2 text-xs text-muted">المساءل (Accountable) واحد فقط، ويتبع المسمى والشخص المحددين في المهمة.</p>
      {l.data.map((a) => (
        <div key={a.id} className="flex items-center gap-2 border-b border-sand py-2 text-sm">
          <b className="w-48 shrink-0">{RACI[a.assignment_type]}</b>
          <span>{[a.department_id && ops.dept(a.department_id), a.responsible_role_id && ops.title(a.responsible_role_id), a.assigned_user_id && ops.person(a.assigned_user_id)].filter(Boolean).join(" · ")}</span>
          {can && a.assignment_type !== "accountable" && <button className="ms-auto text-muted hover:text-danger" onClick={() => rm(a.id)} aria-label="إزالة"><Trash2 className="h-4 w-4" /></button>}
        </div>
      ))}
      {can && (
        <div className="mt-3 grid gap-2 sm:grid-cols-4">
          <select className="input" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value as RaciType })}>{(["responsible", "consulted", "informed"] as RaciType[]).map((k) => <option key={k} value={k}>{RACI[k]}</option>)}</select>
          <Pick value={f.role} onChange={(v) => setF({ ...f, role: v })} options={ops.titles.map((x) => ({ id: x.id, label: `${x.name_ar} · ${ops.dept(x.department_id)}` }))} empty="المسمى" />
          <Pick value={f.user} onChange={(v) => setF({ ...f, user: v })} options={ops.people.filter((p) => p.active).map((p) => ({ id: p.id, label: p.full_name }))} empty="الشخص (اختياري)" />
          <button className="btn-ghost btn-sm" onClick={add}><Plus className="h-4 w-4" /> إضافة</button>
        </div>
      )}
    </div>
  );
}
