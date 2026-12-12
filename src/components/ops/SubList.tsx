"use client";
import { useState } from "react";
import { Plus } from "lucide-react";
import { sb } from "@/lib/supabase";
import { useLoad, useOps } from "@/lib/ops/data";
import type { Deliverable, Milestone, Priority, Requirement } from "@/lib/ops/types";
import { PRIORITY, SIMPLE_STATUS, todayRiyadh } from "@/lib/ops/labels";
import { Badge, Field, Modal, useToast } from "@/components/ui";
import { Spinner } from "@/components/brand";
import { Confirm, Empty, Pick, Pill, fmtD } from "./ui";

type Kind = "milestones" | "deliverables" | "requirements";
const CFG = {
  milestones: { table: "project_milestones", title: "المراحل الرئيسية", statuses: ["pending", "in_progress", "completed", "missed", "cancelled"], add: "مرحلة" },
  deliverables: { table: "project_deliverables", title: "المخرجات ومعايير القبول", statuses: ["pending", "in_progress", "submitted", "approved", "rejected", "cancelled"], add: "مخرج" },
  requirements: { table: "client_requirements", title: "متطلبات العميل", statuses: ["open", "in_progress", "met", "not_met", "cancelled"], add: "متطلب" },
} as const;
type Row = Partial<Milestone & Deliverable & Requirement>;

export function SubList({ kind, projectId, canEdit, canApprove }: { kind: Kind; projectId: string; canEdit: boolean; canApprove?: boolean }) {
  const ops = useOps();
  const toast = useToast();
  const c = CFG[kind];
  const [edit, setEdit] = useState<Row | null>(null);
  const list = useLoad<Row[]>(() => sb().from(c.table).select("*").eq("project_id", projectId).order("due_date", { nullsFirst: false }).order("created_at"), [projectId, kind]);
  const label = (r: Row) => (kind === "requirements" ? r.requirement : r.title) ?? "";
  const save = async () => {
    if (!edit || !label(edit).trim()) return toast("العنوان مطلوب", "warn");
    const base: Record<string, unknown> = { project_id: projectId, due_date: edit.due_date || null, status: edit.status ?? c.statuses[0] };
    const v: Record<string, unknown> = kind === "milestones" ? { ...base, title: edit.title, description: edit.description || null, owner_role_id: edit.owner_role_id || null, completed_at: edit.status === "completed" ? edit.completed_at ?? new Date().toISOString() : null }
      : kind === "deliverables" ? { ...base, title: edit.title, description: edit.description || null, acceptance_criteria: edit.acceptance_criteria || null}
      : { ...base, requirement: edit.requirement, category: edit.category || "general", priority: edit.priority ?? "medium", owner_role_id: edit.owner_role_id || null };
    if (kind === "deliverables" && edit.status === "approved" && !canApprove) return toast("الاعتماد يتطلب صلاحية الاعتماد", "warn");
    const { error } = edit.id ? await sb().from(c.table).update(v).eq("id", edit.id) : await sb().from(c.table).insert(v);
    if (error) return toast(error.message, "err");
    setEdit(null); toast("تم الحفظ ✓"); void list.reload();
  };
  const approve = async (r: Row) => {
    const { error } = await sb().from(c.table).update({ status: "approved" }).eq("id", r.id!);
    if (error) return toast(error.message, "err");
    void list.reload();
  };
  const remove = async (r: Row) => { const { error } = await sb().from(c.table).delete().eq("id", r.id!); if (error) toast(error.message, "err"); else void list.reload(); };
  if (!list.data) return <Spinner />;
  const today = todayRiyadh();
  return (
    <div className="space-y-3">
      <div className="flex items-center"><h3 className="font-bold text-navy">{c.title}</h3>{canEdit && <button className="btn-primary btn-sm ms-auto" onClick={() => setEdit({ status: c.statuses[0] })}><Plus className="h-4 w-4" /> {c.add}</button>}</div>
      {!list.data.length ? <Empty title={`لا توجد ${c.title}`} /> : (
        <div className="card divide-y divide-sand">
          {list.data.map((r) => {
            const late = r.due_date && r.due_date < today && !["completed", "approved", "met", "cancelled"].includes(r.status ?? "");
            return (
              <div key={r.id} className="flex flex-wrap items-start gap-2 p-3 text-sm">
                <div className="min-w-0 flex-1">
                  <div className="font-semibold">{label(r)}</div>
                  {(r.description || r.acceptance_criteria) && <div className="text-xs text-muted">{r.acceptance_criteria ? `معيار القبول: ${r.acceptance_criteria}` : r.description}</div>}
                  <div className="text-xs text-muted">{r.owner_role_id ? `المسؤول: ${ops.title(r.owner_role_id)} · ` : ""}{r.category && r.category !== "general" ? `${r.category} · ` : ""}الاستحقاق: <span className={late ? "font-bold text-danger" : ""}>{fmtD(r.due_date)}</span>{r.approved_at ? ` · اعتُمد ${fmtD(r.approved_at)}` : ""}</div>
                </div>
                {r.priority && <Pill map={PRIORITY} value={r.priority} />}
                <Badge tone={["completed", "approved", "met"].includes(r.status ?? "") ? "forest" : late ? "danger" : r.status === "rejected" || r.status === "not_met" ? "danger" : "navy"}>{SIMPLE_STATUS[r.status ?? ""] ?? r.status}</Badge>
                {kind === "deliverables" && canApprove && r.status === "submitted" && <Confirm label="اعتماد" message={`اعتماد المخرج «${r.title}»؟`} onConfirm={() => approve(r)} className="btn-primary btn-sm" />}
                {canEdit && <button className="btn-ghost btn-sm" onClick={() => setEdit(r)}>تعديل</button>}
                {canEdit && <Confirm label="حذف" message="حذف هذا السجل؟" onConfirm={() => remove(r)} />}
              </div>
            );
          })}
        </div>
      )}
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? "تعديل" : c.add} footer={<><button className="btn-primary flex-1" onClick={save}>حفظ</button><button className="btn-ghost" onClick={() => setEdit(null)}>إلغاء</button></>}>
        {edit && (
          <div className="grid gap-3">
            {kind === "requirements"
              ? <Field label="المتطلب"><textarea className="input" value={edit.requirement ?? ""} onChange={(e) => setEdit({ ...edit, requirement: e.target.value })} /></Field>
              : <Field label="العنوان"><input className="input" value={edit.title ?? ""} onChange={(e) => setEdit({ ...edit, title: e.target.value })} /></Field>}
            {kind !== "requirements" && <Field label="الوصف"><textarea className="input" value={edit.description ?? ""} onChange={(e) => setEdit({ ...edit, description: e.target.value })} /></Field>}
            {kind === "deliverables" && <Field label="معايير القبول"><textarea className="input" value={edit.acceptance_criteria ?? ""} onChange={(e) => setEdit({ ...edit, acceptance_criteria: e.target.value })} /></Field>}
            {kind === "requirements" && (
              <div className="grid grid-cols-2 gap-3">
                <Field label="الفئة"><input className="input" value={edit.category ?? ""} onChange={(e) => setEdit({ ...edit, category: e.target.value })} placeholder="مثال: لوجستي، تقرير، سلامة" /></Field>
                <Field label="الأولوية"><select className="input" value={edit.priority ?? "medium"} onChange={(e) => setEdit({ ...edit, priority: e.target.value as Priority })}>{(Object.keys(PRIORITY) as Priority[]).map((k) => <option key={k} value={k}>{PRIORITY[k].label}</option>)}</select></Field>
              </div>
            )}
            {kind !== "deliverables" && <Field label="المسمى المسؤول"><Pick value={edit.owner_role_id} onChange={(v) => setEdit({ ...edit, owner_role_id: v })} options={ops.titles.map((t) => ({ id: t.id, label: `${t.name_ar} · ${ops.dept(t.department_id)}` }))} /></Field>}
            <div className="grid grid-cols-2 gap-3">
              <Field label="الاستحقاق"><input type="date" className="input" value={edit.due_date ?? ""} onChange={(e) => setEdit({ ...edit, due_date: e.target.value })} /></Field>
              <Field label="الحالة"><select className="input" value={edit.status} onChange={(e) => setEdit({ ...edit, status: e.target.value })}>{c.statuses.filter((s) => s !== "approved" || canApprove).map((s) => <option key={s} value={s}>{SIMPLE_STATUS[s]}</option>)}</select></Field>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
