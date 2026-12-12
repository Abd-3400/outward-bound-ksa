"use client";
import { useState } from "react";
import Link from "next/link";
import { CheckCircle2, Plus } from "lucide-react";
import { RoleGate } from "@/components/AppShell";
import { Badge, Field, Modal, PageHeader, useToast } from "@/components/ui";
import { Spinner } from "@/components/brand";
import { useAuth } from "@/lib/auth";
import { useCached } from "@/lib/hooks";
import { sb } from "@/lib/supabase";
import { TASK_KIND_LABELS, TASK_STATUS_LABELS, fmtRiyadh } from "@/lib/journey/shared";
import type { Course, Participant, Profile, StaffTask } from "@/lib/types";

export default function TasksPage() {
  return (
    <RoleGate roles={["admin", "coordinator"]}>
      <Tasks />
    </RoleGate>
  );
}

function Tasks() {
  const toast = useToast();
  const { profile } = useAuth();
  const [status, setStatus] = useState<"open" | "done">("open");
  const [mine, setMine] = useState(false);
  const tasks = useCached<StaffTask[]>("tasks:" + status, () => {
    const q = sb().from("staff_tasks").select("*");
    return status === "open" ? q.neq("status", "done").order("due_at", { ascending: true }).limit(300) : q.eq("status", "done").order("done_at", { ascending: false }).limit(300);
  });
  const people = useCached<Profile[]>("profiles", () => sb().from("profiles").select("*").eq("active", true).order("full_name"));
  const courses = useCached<Course[]>("journey:courses", () => sb().from("courses").select("*").neq("status", "archived").order("start_date", { ascending: false }));
  const parts = useCached<Pick<Participant, "id" | "full_name">[]>("tasks:parts", () => sb().from("participants").select("id,full_name"));
  const [create, setCreate] = useState<{ title: string; details: string; assignee_id: string; due: string; course_id: string } | null>(null);

  const staff = (people.data ?? []).filter((p) => p.role === "admin" || p.role === "coordinator");
  const name = (id: string | null) => (people.data ?? []).find((p) => p.id === id)?.full_name ?? "—";
  const pname = (id: string | null) => (parts.data ?? []).find((p) => p.id === id)?.full_name;
  const list = (tasks.data ?? []).filter((t) => !mine || t.assignee_id === profile?.id);
  const now = Date.now();

  const update = async (t: StaffTask, patch: Partial<StaffTask>) => {
    const { error } = await sb().from("staff_tasks").update({ ...patch, ...(patch.status === "done" ? { done_at: new Date().toISOString(), done_by: profile?.id } : patch.status ? { done_at: null } : {}) }).eq("id", t.id);
    if (error) return toast(error.message, "err");
    toast(patch.status === "done" ? "أُنجزت المهمة ✓" : "تم التحديث ✓");
    void tasks.reload();
  };
  const add = async () => {
    if (!create?.title.trim()) return toast("اكتب عنوان المهمة", "warn");
    const { error } = await sb().from("staff_tasks").insert({
      title: create.title.trim(), details: create.details || null, assignee_id: create.assignee_id || profile?.id, kind: "manual",
      due_at: create.due ? new Date(create.due).toISOString() : null, course_id: create.course_id || null, created_by: profile?.id,
    });
    if (error) return toast(error.message, "err");
    setCreate(null);
    toast("أُضيفت المهمة ✓");
    void tasks.reload();
  };

  return (
    <div className="space-y-4 pb-10">
      <PageHeader title="مهام المتابعة" subtitle="متابعات يحتاجها المشاركون من موظف" actions={<button className="btn-primary btn-sm" onClick={() => setCreate({ title: "", details: "", assignee_id: profile?.id ?? "", due: "", course_id: "" })}><Plus className="h-4 w-4" /> مهمة</button>} />
      <div className="flex flex-wrap gap-2">
        {(["open", "done"] as const).map((s) => <button key={s} className={`chip ${status === s ? "bg-navy text-white" : "bg-white"}`} onClick={() => setStatus(s)}>{s === "open" ? "المفتوحة" : "المنجزة"}</button>)}
        <button className={`chip ${mine ? "bg-forest text-white" : "bg-white"}`} onClick={() => setMine(!mine)}>مهامي فقط</button>
      </div>
      {tasks.loading && !tasks.data && <Spinner />}
      <div className="space-y-2">
        {list.map((t) => {
          const late = t.status !== "done" && t.due_at && new Date(t.due_at).getTime() < now;
          return (
            <div key={t.id} className="card p-4">
              <div className="flex flex-wrap items-start gap-2">
                <div className="min-w-0 flex-1">
                  <div className="font-semibold">{t.title}</div>
                  {t.details && <p className="mt-1 whitespace-pre-wrap text-sm text-muted">{t.details}</p>}
                  <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
                    <Badge tone="navy">{TASK_KIND_LABELS[t.kind] ?? t.kind}</Badge>
                    <Badge tone={t.status === "done" ? "forest" : t.status === "in_progress" ? "desert" : "muted"}>{TASK_STATUS_LABELS[t.status]}</Badge>
                    {t.due_at && <Badge tone={late ? "danger" : "muted"}>الاستحقاق: {fmtRiyadh(t.due_at)}</Badge>}
                    {t.participant_id && <Link className="text-navy-light underline" href={`/journey/participant?id=${t.participant_id}`}>{pname(t.participant_id) ?? "المشارك"}</Link>}
                  </div>
                </div>
                <div className="flex flex-col items-stretch gap-2 sm:w-52">
                  <select className="input py-2 text-sm" value={t.assignee_id ?? ""} onChange={(e) => update(t, { assignee_id: e.target.value || null })} aria-label="المسؤول">
                    <option value="">— غير مسند —</option>
                    {staff.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
                  </select>
                  {t.status !== "done" ? (
                    <div className="flex gap-2">
                      {t.status === "open" && <button className="btn-ghost btn-sm flex-1" onClick={() => update(t, { status: "in_progress" })}>بدء</button>}
                      <button className="btn-secondary btn-sm flex-1" onClick={() => update(t, { status: "done" })}><CheckCircle2 className="h-4 w-4" /> إنجاز</button>
                    </div>
                  ) : (
                    <button className="btn-ghost btn-sm" onClick={() => update(t, { status: "open" })}>إعادة فتح</button>
                  )}
                </div>
              </div>
              <div className="mt-2 text-[11px] text-muted">أُنشئت {fmtRiyadh(t.created_at)} · المسؤول: {name(t.assignee_id)}{t.done_at ? ` · أُنجزت ${fmtRiyadh(t.done_at)}` : ""}</div>
            </div>
          );
        })}
        {tasks.data && !list.length && <div className="card p-8 text-center text-muted">لا توجد مهام {status === "open" ? "مفتوحة" : "منجزة"} 🎉</div>}
      </div>

      <Modal open={!!create} onClose={() => setCreate(null)} title="مهمة جديدة" footer={<><button className="btn-primary flex-1" onClick={add}>إضافة</button><button className="btn-ghost" onClick={() => setCreate(null)}>إلغاء</button></>}>
        {create && (
          <div className="grid gap-3">
            <Field label="العنوان"><input className="input" value={create.title} onChange={(e) => setCreate({ ...create, title: e.target.value })} /></Field>
            <Field label="التفاصيل"><textarea className="input min-h-[80px]" value={create.details} onChange={(e) => setCreate({ ...create, details: e.target.value })} /></Field>
            <Field label="المسؤول">
              <select className="input" value={create.assignee_id} onChange={(e) => setCreate({ ...create, assignee_id: e.target.value })}>
                {staff.map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
              </select>
            </Field>
            <Field label="الدورة (اختياري)">
              <select className="input" value={create.course_id} onChange={(e) => setCreate({ ...create, course_id: e.target.value })}>
                <option value="">—</option>
                {(courses.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </Field>
            <Field label="تاريخ الاستحقاق"><input type="datetime-local" className="input" value={create.due} onChange={(e) => setCreate({ ...create, due: e.target.value })} /></Field>
          </div>
        )}
      </Modal>
    </div>
  );
}
