"use client";
/** Phase 6 — internal operations: field/column definitions and shared panels (issues, decisions, change requests). */
import { useState } from "react";
import Link from "next/link";
import { sb } from "@/lib/supabase";
import { useOps } from "@/lib/ops/data";
import { useAuth } from "@/lib/auth";
import {
  ACTION_STATUS, CR_STATUS, DECISION_REL, DECISION_STATUS, DECISION_TYPE, DELIV_STATUS, DEV_AREA, FREQ, INIT_STATUS, IR_STATUS, IR_TYPE, ISSUE_CAT, ISSUE_SEV,
  ISSUE_STATUS, MEETING_STATUS, MEETING_TYPE, PRIO, PROGRESS_METHOD, SOP_CAT, SOP_STATUS, money, todayRiyadh,
} from "@/lib/ops/labels";
import { Field, Modal, useToast } from "@/components/ui";
import { Progress, fmtD, fmtDT } from "./ui";
import { Registry, pill, txt, type ColDef, type FieldDef, type Row } from "./Registry";

const late = (d: unknown, done: boolean) => !!d && !done && String(d) < todayRiyadh();
const dueCell = (r: Row, done: string[], key = "due_date", st = "status") =>
  <span className={late(r[key], done.includes(String(r[st]))) ? "font-bold text-danger" : ""}>{fmtD(r[key] as string)}</span>;
const code = (c: unknown, t: unknown) => <><div className="font-semibold">{String(t ?? "")}</div><div className="text-xs text-muted">{String(c ?? "")}</div></>;
export const initiativeRef = { table: "development_initiatives", label: "initiative_code,title", notDeleted: true, order: "initiative_code" };
export const projectRef = { table: "projects", label: "project_code,project_name", notDeleted: true, order: "project_code" };

/** A button that asks for optional text fields and then patches one row. */
export function Act({ table, id, label, patch, ask = [], className = "btn-ghost btn-sm", message, onDone }: {
  table: string; id: string; label: string; patch: Row; ask?: { key: string; label: string; required?: boolean }[]; className?: string; message?: string; onDone: () => void;
}) {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [v, setV] = useState<Row>({});
  const [busy, setBusy] = useState(false);
  const run = async () => {
    for (const a of ask) if (a.required && !String(v[a.key] ?? "").trim()) return toast(`${a.label} مطلوب`, "warn");
    setBusy(true);
    const { data, error } = await sb().from(table).update({ ...patch, ...v }).eq("id", id).select("id");
    setBusy(false);
    if (error) return toast(error.message, "err");
    if (!data?.length) return toast("ليست لديك صلاحية", "err");
    toast("تم ✓"); setOpen(false); onDone();
  };
  return (
    <>
      <button type="button" className={className} onClick={() => { setV({}); setOpen(true); }}>{label}</button>
      <Modal open={open} onClose={() => setOpen(false)} title={label}
        footer={<><button className="btn-primary flex-1" disabled={busy} onClick={run}>{busy ? "جارٍ…" : "تأكيد"}</button><button className="btn-ghost" onClick={() => setOpen(false)}>إلغاء</button></>}>
        {message && <p className="mb-3 text-sm">{message}</p>}
        <div className="grid gap-3">{ask.map((a) => <Field key={a.key} label={a.label + (a.required ? " *" : "")}><textarea className="input" value={String(v[a.key] ?? "")} onChange={(e) => setV({ ...v, [a.key]: e.target.value })} /></Field>)}</div>
      </Modal>
    </>
  );
}

// ------------------------------------------------------------------ development initiatives
export const INIT_FIELDS: FieldDef[] = [
  { key: "title", label: "عنوان المبادرة", type: "text", required: true, full: true },
  { key: "development_area", label: "مجال التطوير", type: "select", options: DEV_AREA, required: true },
  { key: "priority", label: "الأولوية", type: "select", options: PRIO, required: true },
  { key: "problem_statement", label: "المشكلة أو الفرصة", type: "textarea" },
  { key: "objective", label: "الهدف", type: "textarea" },
  { key: "expected_deliverable", label: "المخرج المتوقع", type: "textarea" },
  { key: "success_metrics", label: "مؤشرات النجاح", type: "textarea" },
  { key: "sponsor_role_id", label: "الراعي (المسمى)", type: "title" },
  { key: "owner_role_id", label: "المسمى المسؤول", type: "title" },
  { key: "owner_user_id", label: "مسؤول المبادرة", type: "person" },
  { key: "department_id", label: "القسم", type: "dept" },
  { key: "start_date", label: "البداية", type: "date" }, { key: "target_date", label: "التاريخ المستهدف", type: "date" },
  { key: "status", label: "الحالة", type: "select", options: INIT_STATUS, required: true },
  { key: "progress_method", label: "طريقة حساب التقدم", type: "select", options: PROGRESS_METHOD, required: true },
  { key: "progress_percent", label: "نسبة التقدم اليدوية", type: "number", min: 0, max: 100, hide: (r) => r.progress_method !== "manual" },
  { key: "blocker_description", label: "سبب التوقف", type: "textarea", hide: (r) => r.status !== "blocked" },
  { key: "outcome", label: "النتيجة المتحققة", type: "textarea", hint: "مطلوبة عند الإكمال" },
  { key: "notes", label: "ملاحظات", type: "textarea" },
];
export const INIT_COLS: ColDef[] = [
  { label: "المبادرة", render: (r) => <Link className="hover:underline" href={`/ops/initiative?id=${r.id}`}>{code(r.initiative_code, r.title)}</Link> },
  { label: "المجال", render: (r) => pill(DEV_AREA, r.development_area) },
  { label: "المسؤول", render: (r, x) => txt(r.owner_user_id ? x.person(r.owner_user_id) : x.title(r.owner_role_id)) },
  { label: "الأولوية", render: (r) => pill(PRIO, r.priority) },
  { label: "التقدم", render: (r) => <div className="w-28"><Progress value={Number(r.progress ?? 0)} /></div> },
  { label: "المهام", render: (r) => <span className="text-xs">{String(r.open_tasks ?? 0)} مفتوحة / {String(r.task_count ?? 0)}{Number(r.overdue_tasks) > 0 && <span className="text-danger"> · {String(r.overdue_tasks)} متأخرة</span>}</span> },
  { label: "المستهدف", render: (r) => dueCell(r, ["completed", "cancelled"], "target_date") },
  { label: "الحالة", render: (r) => pill(INIT_STATUS, r.status) },
];
export const DELIV_FIELDS: FieldDef[] = [
  { key: "title", label: "المخرج", type: "text", required: true, full: true },
  { key: "acceptance_criteria", label: "معايير القبول", type: "textarea" },
  { key: "due_date", label: "الاستحقاق", type: "date" },
  { key: "status", label: "الحالة", type: "select", options: DELIV_STATUS, required: true, hint: "الاعتماد من إجراءات الصف" },
  { key: "evidence_note", label: "الدليل / رابط الملف", type: "textarea" },
];

// ------------------------------------------------------------------ SOPs
export const SOP_FIELDS: FieldDef[] = [
  { key: "title", label: "عنوان الإجراء", type: "text", required: true, full: true },
  { key: "category", label: "الفئة", type: "select", options: SOP_CAT, required: true },
  { key: "version", label: "الإصدار", type: "text", required: true },
  { key: "summary", label: "الملخص", type: "textarea" },
  { key: "document_url", label: "رابط الوثيقة (https)", type: "text", full: true },
  { key: "owner_department_id", label: "القسم المالك", type: "dept" }, { key: "owner_role_id", label: "المسمى المالك", type: "title" },
  { key: "initiative_id", label: "مبادرة التطوير", type: "ref", ref: initiativeRef },
  { key: "review_date", label: "تاريخ المراجعة القادم", type: "date" },
  { key: "status", label: "الحالة", type: "select", options: { draft: SOP_STATUS.draft, under_review: SOP_STATUS.under_review }, required: true, hint: "الاعتماد والنشر من إجراءات الصف", lockOnEdit: true },
];
export const SOP_COLS: ColDef[] = [
  { label: "الإجراء", render: (r) => code(`${r.document_code ?? ""} · v${r.version}`, r.title) },
  { label: "الفئة", render: (r) => pill(SOP_CAT, r.category) },
  { label: "المالك", render: (r, x) => txt(r.owner_department_id ? x.dept(r.owner_department_id) : null) },
  { label: "السريان", render: (r) => txt(fmtD(r.effective_date as string)) },
  { label: "المراجعة", render: (r) => <span className={r.review_overdue ? "font-bold text-danger" : ""}>{fmtD(r.review_date as string)}</span> },
  { label: "الوثيقة", render: (r) => r.document_url ? <a className="text-navy underline" target="_blank" rel="noreferrer" href={String(r.document_url)}>فتح</a> : txt(null) },
  { label: "الحالة", render: (r) => pill(SOP_STATUS, r.status) },
];

// ------------------------------------------------------------------ internal requests
export const IR_FIELDS: FieldDef[] = [
  { key: "title", label: "عنوان الطلب", type: "text", required: true, full: true },
  { key: "request_type", label: "النوع", type: "select", options: IR_TYPE, required: true },
  { key: "priority", label: "الأولوية", type: "select", options: PRIO, required: true },
  { key: "description", label: "التفاصيل", type: "textarea" },
  { key: "responsible_department_id", label: "القسم المسؤول", type: "dept", required: true },
  { key: "responsible_role_id", label: "المسمى المسؤول", type: "title" },
  { key: "responsible_user_id", label: "الشخص المسؤول", type: "person" },
  { key: "due_date", label: "مطلوب قبل", type: "date" },
  { key: "linked_project_id", label: "مشروع مرتبط", type: "ref", ref: projectRef },
  { key: "linked_initiative_id", label: "مبادرة مرتبطة", type: "ref", ref: initiativeRef },
];
export const IR_COLS: ColDef[] = [
  { label: "الطلب", render: (r) => code(r.request_code, r.title) },
  { label: "النوع", render: (r) => pill(IR_TYPE, r.request_type) },
  { label: "من", render: (r, x) => <span className="text-xs">{x.person(r.requester_user_id)}<br /><span className="text-muted">{x.dept(r.requesting_department_id)}</span></span> },
  { label: "إلى", render: (r, x) => <span className="text-xs">{x.dept(r.responsible_department_id)}{r.responsible_user_id ? <><br /><span className="text-muted">{x.person(r.responsible_user_id)}</span></> : null}</span> },
  { label: "الأولوية", render: (r) => pill(PRIO, r.priority) },
  { label: "مطلوب قبل", render: (r) => dueCell(r, ["completed", "rejected", "cancelled"]) },
  { label: "الحالة", render: (r) => <>{pill(IR_STATUS, r.status)}{r.resolution ? <div className="mt-1 max-w-[16rem] text-xs text-muted">{String(r.resolution)}</div> : null}</> },
];

// ------------------------------------------------------------------ recurring rules
export const RULE_FIELDS: FieldDef[] = [
  { key: "title", label: "عنوان المهمة الدورية", type: "text", required: true, full: true },
  { key: "description", label: "الوصف", type: "textarea" },
  { key: "frequency", label: "التكرار", type: "select", options: FREQ, required: true },
  { key: "interval_count", label: "كل (عدد)", type: "number", min: 1, max: 12, required: true, hint: "مثال: كل 2 أسبوع" },
  { key: "start_date", label: "أول استحقاق", type: "date", required: true }, { key: "end_date", label: "ينتهي في", type: "date" },
  { key: "lead_days", label: "تُنشأ المهمة قبل الاستحقاق بـ (يوم)", type: "number", min: 0, max: 90, required: true },
  { key: "department_id", label: "القسم", type: "dept", required: true },
  { key: "responsible_role_id", label: "المسمى المسؤول", type: "title" }, { key: "assignee_user_id", label: "الشخص المسؤول", type: "person" },
  { key: "priority", label: "الأولوية", type: "select", options: PRIO, required: true },
  { key: "initiative_id", label: "مبادرة مرتبطة", type: "ref", ref: initiativeRef },
  { key: "is_active", label: "فعّالة", type: "bool" },
];
export const RULE_COLS: ColDef[] = [
  { label: "المهمة", render: (r) => <><div className="font-semibold">{String(r.title)}</div><div className="text-xs text-muted">{FREQ[String(r.frequency)]?.label}{Number(r.interval_count) > 1 ? ` · كل ${r.interval_count}` : ""}</div></> },
  { label: "القسم / المسؤول", render: (r, x) => <span className="text-xs">{x.dept(r.department_id)}<br /><span className="text-muted">{r.assignee_user_id ? x.person(r.assignee_user_id) : x.title(r.responsible_role_id)}</span></span> },
  { label: "الاستحقاق القادم", render: (r) => txt(r.is_active ? fmtD(r.next_due as string) : "موقوفة") },
  { label: "آخر توليد", render: (r) => txt(fmtD(r.last_generated_due as string)) },
  { label: "المهام", render: (r) => <span className="text-xs">{String(r.open_count ?? 0)} مفتوحة / {String(r.generated_count ?? 0)}</span> },
];

// ------------------------------------------------------------------ meetings
export const MEETING_FIELDS: FieldDef[] = [
  { key: "title", label: "عنوان الاجتماع", type: "text", required: true, full: true },
  { key: "meeting_type", label: "النوع", type: "select", options: MEETING_TYPE, required: true },
  { key: "meeting_date", label: "الموعد", type: "datetime", required: true },
  { key: "department_id", label: "القسم", type: "dept" },
  { key: "organizer_user_id", label: "المنظم", type: "person" },
  { key: "project_id", label: "مشروع", type: "ref", ref: projectRef },
  { key: "initiative_id", label: "مبادرة تطوير", type: "ref", ref: initiativeRef },
  { key: "attendees", label: "الحضور", type: "textarea" }, { key: "agenda", label: "جدول الأعمال", type: "textarea" },
  { key: "minutes", label: "المحضر", type: "textarea", hint: "مطلوب عند تسجيل الانعقاد" },
  { key: "status", label: "الحالة", type: "select", options: MEETING_STATUS, required: true },
];
export const MEETING_COLS: ColDef[] = [
  { label: "الاجتماع", render: (r) => <Link className="hover:underline" href={`/ops/meeting?id=${r.id}`}>{code(r.meeting_code, r.title)}</Link> },
  { label: "النوع", render: (r) => pill(MEETING_TYPE, r.meeting_type) },
  { label: "الموعد", render: (r) => txt(fmtDT(r.meeting_date as string)) },
  { label: "المنظم", render: (r, x) => txt(x.person(r.organizer_user_id)) },
  { label: "الحالة", render: (r) => pill(MEETING_STATUS, r.status) },
];
export const ACTION_FIELDS: FieldDef[] = [
  { key: "action_title", label: "الإجراء المطلوب", type: "text", required: true, full: true },
  { key: "owner_role_id", label: "المسمى المسؤول", type: "title" }, { key: "owner_user_id", label: "الشخص المسؤول", type: "person" },
  { key: "due_date", label: "الاستحقاق", type: "date" },
  { key: "status", label: "الحالة", type: "select", options: ACTION_STATUS, required: true },
];
export const ACTION_COLS: ColDef[] = [
  { label: "الإجراء", render: (r) => <span className="font-semibold">{String(r.action_title)}</span> },
  { label: "المسؤول", render: (r, x) => txt(r.owner_user_id ? x.person(r.owner_user_id) : x.title(r.owner_role_id)) },
  { label: "الاستحقاق", render: (r) => dueCell(r, ["done", "cancelled"]) },
  { label: "الحالة", render: (r) => pill(ACTION_STATUS, r.status) },
  { label: "المهمة", render: (r) => r.task_id ? <Link className="text-xs text-navy underline" href={`/ops/task?id=${r.task_id}`}>فتح المهمة</Link> : txt(null) },
];

// ------------------------------------------------------------------ issues
export const issueFields = (scoped: boolean): FieldDef[] => [
  { key: "title", label: "العائق", type: "text", required: true, full: true },
  { key: "description", label: "الوصف", type: "textarea" },
  { key: "severity", label: "الخطورة", type: "select", options: ISSUE_SEV, required: true },
  { key: "category", label: "الفئة", type: "select", options: ISSUE_CAT, required: true },
  ...(scoped ? [] : [{ key: "project_id", label: "مشروع", type: "ref", ref: projectRef } as FieldDef, { key: "development_initiative_id", label: "مبادرة", type: "ref", ref: initiativeRef } as FieldDef]),
  { key: "owner_role_id", label: "المسمى المسؤول", type: "title" }, { key: "owner_user_id", label: "الشخص المسؤول", type: "person" },
  { key: "due_date", label: "مطلوب حله قبل", type: "date" },
  { key: "status", label: "الحالة", type: "select", options: ISSUE_STATUS, required: true },
  { key: "resolution", label: "طريقة الحل", type: "textarea", hint: "مطلوبة عند الحل أو الإغلاق" },
];
export const ISSUE_COLS: ColDef[] = [
  { label: "العائق", render: (r) => code(r.issue_code, r.title) },
  { label: "الخطورة", render: (r) => pill(ISSUE_SEV, r.severity) },
  { label: "الفئة", render: (r) => pill(ISSUE_CAT, r.category) },
  { label: "المسؤول", render: (r, x) => txt(r.owner_user_id ? x.person(r.owner_user_id) : x.title(r.owner_role_id)) },
  { label: "مطلوب قبل", render: (r) => dueCell(r, ["resolved", "closed"]) },
  { label: "الحالة", render: (r) => pill(ISSUE_STATUS, r.status) },
];

export function IssuesPanel({ scope, title }: { scope: Record<string, string>; title?: string }) {
  const ops = useOps();
  const me = useAuth().profile?.id;
  const scoped = Object.keys(scope).length > 0;
  return <Registry title={title} table="issues" scope={scope} fields={issueFields(scoped)} columns={ISSUE_COLS} order={[{ col: "raised_at", asc: false }]}
    statusKey="status" statusMap={ISSUE_STATUS} extraFilter={{ key: "severity", label: "الخطورة", options: ISSUE_SEV }} search={["title", "issue_code"]}
    defaults={{ severity: "medium", category: "operations", status: "open" }} canCreate={ops.hasAccess}
    canEdit={(r: Row) => ops.can("internal.manage") || ops.can("projects.edit") || r.owner_user_id === me || r.raised_by === me}
    addLabel="عائق" empty="لا توجد عوائق مسجلة" />;
}

// ------------------------------------------------------------------ decisions
export const DECISION_FIELDS: FieldDef[] = [
  { key: "title", label: "القرار المطلوب", type: "text", required: true, full: true },
  { key: "description", label: "الخلفية والخيارات", type: "textarea" },
  { key: "decision_type", label: "النوع", type: "select", options: DECISION_TYPE, required: true },
  { key: "decision_owner_role_id", label: "صاحب القرار (المسمى)", type: "title" },
  { key: "decision_owner_user_id", label: "صاحب القرار", type: "person", hint: "إن تُرك فارغًا يُبلَّغ من يملك صلاحية القرارات" },
  { key: "due_date", label: "مطلوب قبل", type: "date" },
];
export const DECISION_COLS: ColDef[] = [
  { label: "القرار", render: (r) => <>{code(r.decision_code, r.title)}{r.decision ? <div className="mt-1 max-w-[18rem] text-xs text-forest">{String(r.decision)}</div> : null}</> },
  { label: "النوع", render: (r) => pill(DECISION_TYPE, r.decision_type) },
  { label: "مرتبط بـ", render: (r) => pill(DECISION_REL, r.related_entity_type) },
  { label: "صاحب القرار", render: (r, x) => txt(r.decision_owner_user_id ? x.person(r.decision_owner_user_id) : x.title(r.decision_owner_role_id)) },
  { label: "مطلوب قبل", render: (r) => dueCell(r, ["approved", "rejected", "deferred", "cancelled"]) },
  { label: "الحالة", render: (r, x) => <>{pill(DECISION_STATUS, r.status)}{r.decided_by ? <div className="text-xs text-muted">{x.person(r.decided_by)} · {fmtD(r.decided_at as string)}</div> : null}</> },
];

export function DecisionsPanel({ rel, title }: { rel?: { type: string; id: string }; title?: string }) {
  const ops = useOps();
  const me = useAuth().profile?.id;
  const scope = rel ? { related_entity_type: rel.type, related_entity_id: rel.id } : undefined;
  const canDecide = (r: Row) => r.status === "pending" && (ops.can("decisions.decide") || r.decision_owner_user_id === me);
  return <Registry title={title} table="decisions" scope={scope} fields={DECISION_FIELDS} columns={DECISION_COLS} order={[{ col: "created_at", asc: false }]}
    statusKey="status" statusMap={DECISION_STATUS} extraFilter={rel ? undefined : { key: "related_entity_type", label: "الارتباط", options: DECISION_REL }} search={["title", "decision_code"]}
    defaults={{ decision_type: "operational" }} canCreate={ops.hasAccess} canEdit={(r: Row) => r.status === "pending" && (r.requested_by === me || ops.can("decisions.decide"))}
    addLabel="طلب قرار" empty="لا توجد قرارات"
    actions={(r, x) => canDecide(r) ? <>
      <Act table="decisions" id={String(r.id)} label="موافقة" className="btn-primary btn-sm" patch={{ status: "approved" }} onDone={x.reload}
        ask={[{ key: "decision", label: "نص القرار", required: true }, { key: "rationale", label: "المبرر", required: true }]} />
      <Act table="decisions" id={String(r.id)} label="رفض" className="btn-ghost btn-sm text-danger" patch={{ status: "rejected" }} onDone={x.reload}
        ask={[{ key: "decision", label: "نص القرار", required: true }, { key: "rationale", label: "المبرر", required: true }]} />
      <Act table="decisions" id={String(r.id)} label="تأجيل" patch={{ status: "deferred" }} onDone={x.reload} ask={[{ key: "rationale", label: "سبب التأجيل", required: true }]} />
    </> : null} />;
}

// ------------------------------------------------------------------ change requests
export const CR_FIELDS: FieldDef[] = [
  { key: "requested_change", label: "التغيير المطلوب", type: "textarea", required: true },
  { key: "reason", label: "السبب", type: "textarea" },
  { key: "impact_scope", label: "الأثر على النطاق", type: "textarea" }, { key: "impact_schedule", label: "الأثر على الجدول", type: "textarea" },
  { key: "impact_budget", label: "الأثر على الميزانية (ريال)", type: "money" }, { key: "impact_safety", label: "الأثر على السلامة", type: "textarea" },
];
export const CR_COLS: ColDef[] = [
  { label: "الطلب", render: (r) => <><div className="max-w-[20rem] font-semibold">{String(r.requested_change)}</div><div className="text-xs text-muted">{String(r.change_code ?? "")}</div></> },
  { label: "مقدم الطلب", render: (r, x) => txt(x.person(r.requested_by)) },
  { label: "أثر الميزانية", render: (r) => txt(r.impact_budget != null ? money(Number(r.impact_budget)) : null) },
  { label: "الحالة", render: (r, x) => <>{pill(CR_STATUS, r.approval_status)}{r.decision_notes ? <div className="mt-1 max-w-[14rem] text-xs text-muted">{String(r.decision_notes)} — {x.person(r.approved_by)}</div> : null}</> },
];

export function ChangeRequests({ projectId }: { projectId: string }) {
  const ops = useOps();
  const me = useAuth().profile?.id;
  return <Registry title="طلبات التغيير" table="change_requests" scope={{ project_id: projectId }} fields={CR_FIELDS} columns={CR_COLS}
    statusKey="approval_status" statusMap={CR_STATUS} canCreate={ops.hasAccess}
    canEdit={(r: Row) => ["draft", "rejected"].includes(String(r.approval_status)) && r.requested_by === me}
    canDelete={false} addLabel="طلب تغيير" empty="لا توجد طلبات تغيير"
    actions={(r, x) => {
      const id = String(r.id);
      const st = String(r.approval_status);
      if (["draft", "rejected"].includes(st) && r.requested_by === me) return <Act table="change_requests" id={id} label="تقديم للاعتماد" patch={{ approval_status: "submitted" }} onDone={x.reload} message="تقديم طلب التغيير للاعتماد؟" />;
      if (st === "submitted" && ops.can("projects.approve") && r.requested_by !== me) return <>
        <Act table="change_requests" id={id} label="اعتماد" className="btn-primary btn-sm" patch={{ approval_status: "approved" }} onDone={x.reload} ask={[{ key: "decision_notes", label: "ملاحظات القرار", required: true }]} />
        <Act table="change_requests" id={id} label="رفض" className="btn-ghost btn-sm text-danger" patch={{ approval_status: "rejected" }} onDone={x.reload} ask={[{ key: "decision_notes", label: "سبب الرفض", required: true }]} />
      </>;
      if (st === "approved" && (ops.can("projects.edit") || ops.can("projects.approve"))) return <Act table="change_requests" id={id} label="تم التنفيذ" patch={{ approval_status: "implemented" }} onDone={x.reload} message="تأكيد تنفيذ التغيير المعتمد؟" />;
      return null;
    }} />;
}
