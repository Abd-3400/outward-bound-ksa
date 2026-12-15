"use client";
import { useEffect, useState } from "react";
import { sb } from "@/lib/supabase";
import { useOps } from "@/lib/ops/data";
import type { OpsCourse, Priority, Program, Project, Task } from "@/lib/ops/types";
import { PRIORITY, PROGRAM_STATUS, PROJECT_STATUS, RISK, TASK_STATUS, WORKSTREAM } from "@/lib/ops/labels";
import { Field, Modal, useToast } from "@/components/ui";
import { Pick } from "./ui";
import { isRequester } from "@/lib/nav";

const opts = <K extends string>(m: Record<K, { label: string }>) => (Object.keys(m) as K[]).map((k) => ({ id: k, label: m[k].label }));
const num = (v: string) => (v === "" ? null : Number(v));
const footer = (save: () => void, close: () => void, busy: boolean) => (
  <><button className="btn-primary flex-1" disabled={busy} onClick={save}>{busy ? "جارٍ الحفظ…" : "حفظ"}</button><button className="btn-ghost" onClick={close}>إلغاء</button></>
);

// ------------------------------------------------------------------ operating request (stored as a project)
export const PROGRAM_TYPES = ["برنامج قيادي", "بناء فريق", "برنامج مغامرات خارجية", "مخيم صيفي", "برنامج مدرسي", "برنامج جامعي", "برنامج مؤسسي", "أخرى"];
export const CITIES = ["الرياض", "جدة", "مكة المكرمة", "المدينة المنورة", "الدمام", "الخبر", "أبها", "الطائف", "تبوك", "حائل", "العلا", "الباحة", "جازان", "نجران", "القصيم"];

export function ProjectForm({ value, onClose, onSaved }: { value: Partial<Project>; onClose: () => void; onSaved: (id: string) => void }) {
  const ops = useOps();
  const toast = useToast();
  const [f, setF] = useState<Partial<Project>>(value);
  const [busy, setBusy] = useState(false);
  // the operations team also plans the request (owner, status, priority, risk); upper management only enters it
  const staff = !isRequester(ops.perms);
  const save = async () => {
    if (!f.requesting_entity?.trim()) return toast("الجهة الطالبة مطلوبة", "warn");
    if (!f.program_type?.trim()) return toast("نوع البرنامج مطلوب", "warn");
    if (f.start_date && f.end_date && f.end_date < f.start_date) return toast("تاريخ النهاية قبل البداية", "warn");
    if ((f.planned_participants ?? 0) < 0 || (f.planned_cohorts ?? 0) < 0) return toast("الأعداد لا تكون سالبة", "warn");
    setBusy(true);
    const name = f.project_name?.trim() || `${f.program_type.trim()} — ${f.requesting_entity.trim()}`;
    const v = {
      project_name: name, requesting_entity: f.requesting_entity.trim(), program_type: f.program_type.trim(),
      planned_participants: f.planned_participants ?? null, planned_cohorts: f.planned_cohorts ?? null, preferred_city: f.preferred_city?.trim() || null,
      start_date: f.start_date || null, end_date: f.end_date || null, description: f.description || null, notes: f.notes || null,
      ...(staff ? {
        project_manager_role_id: f.project_manager_role_id || null, project_manager_user_id: f.project_manager_user_id || null,
        status: f.status ?? "received", priority: f.priority ?? "medium", risk_level: f.risk_level ?? "low",
        progress_method: f.progress_method ?? "weighted_tasks", overall_progress: f.overall_progress ?? 0,
      } : {}),
    };
    const r = f.id ? await sb().from("projects").update(v).eq("id", f.id).select("id").single() : await sb().from("projects").insert(v).select("id").single();
    setBusy(false);
    if (r.error) return toast(r.error.message, "err");
    toast("تم الحفظ ✓");
    onSaved(r.data.id);
  };
  const n = (k: "planned_participants" | "planned_cohorts") => (
    <input className="input tabular-nums" type="number" min={0} inputMode="numeric" dir="ltr" value={f[k] ?? ""} onChange={(e) => setF({ ...f, [k]: num(e.target.value) })} />
  );
  return (
    <Modal open onClose={onClose} title={f.id ? `تعديل طلب التشغيل ${f.project_code}` : "طلب تشغيل جديد"} footer={footer(save, onClose, busy)}>
      <div className="grid gap-3">
        <Field label="الجهة الطالبة"><input className="input" placeholder="مثال: شركة / مدرسة / جهة حكومية" value={f.requesting_entity ?? ""} onChange={(e) => setF({ ...f, requesting_entity: e.target.value })} /></Field>
        <Field label="نوع البرنامج">
          <input className="input" list="ob-program-types" value={f.program_type ?? ""} onChange={(e) => setF({ ...f, program_type: e.target.value })} />
          <datalist id="ob-program-types">{PROGRAM_TYPES.map((t) => <option key={t} value={t} />)}</datalist>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="عدد المشاركين">{n("planned_participants")}</Field>
          <Field label="عدد الدفعات">{n("planned_cohorts")}</Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="من تاريخ"><input type="date" className="input" value={f.start_date ?? ""} onChange={(e) => setF({ ...f, start_date: e.target.value })} /></Field>
          <Field label="إلى تاريخ"><input type="date" className="input" value={f.end_date ?? ""} onChange={(e) => setF({ ...f, end_date: e.target.value })} /></Field>
        </div>
        <Field label="المدينة المفضلة">
          <input className="input" list="ob-cities" value={f.preferred_city ?? ""} onChange={(e) => setF({ ...f, preferred_city: e.target.value })} />
          <datalist id="ob-cities">{CITIES.map((c) => <option key={c} value={c} />)}</datalist>
        </Field>
        <Field label="اسم مختصر للطلب (اختياري)" hint="إن تركته فارغًا: نوع البرنامج — الجهة"><input className="input" value={f.project_name ?? ""} onChange={(e) => setF({ ...f, project_name: e.target.value })} /></Field>
        <Field label="ملاحظات"><textarea className="input" value={f.notes ?? ""} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
        {staff && (
          <details className="rounded-xl border border-sand p-3" open={!!f.id}>
            <summary className="cursor-pointer text-sm font-bold text-navy">التخطيط التشغيلي</summary>
            <div className="mt-3 grid gap-3">
              <div className="grid grid-cols-2 gap-3">
                <Field label="المسمى المسؤول"><Pick value={f.project_manager_role_id} onChange={(v) => setF({ ...f, project_manager_role_id: v })} options={ops.titles.filter((t) => t.is_active).map((t) => ({ id: t.id, label: `${t.name_ar} · ${ops.dept(t.department_id)}` }))} /></Field>
                <Field label="الشخص (اختياري)"><Pick value={f.project_manager_user_id} onChange={(v) => setF({ ...f, project_manager_user_id: v })} options={ops.people.filter((p) => p.active && p.ops_role_id).map((p) => ({ id: p.id, label: p.full_name }))} empty="— يحدد لاحقًا —" /></Field>
              </div>
              <div className="grid grid-cols-3 gap-3">
                <Field label="الحالة"><Pick value={f.status ?? "received"} onChange={(v) => setF({ ...f, status: (v ?? "received") as Project["status"] })} options={opts(PROJECT_STATUS)} /></Field>
                <Field label="الأولوية"><Pick value={f.priority ?? "medium"} onChange={(v) => setF({ ...f, priority: (v ?? "medium") as Priority })} options={opts(PRIORITY)} /></Field>
                <Field label="مستوى المخاطر"><Pick value={f.risk_level ?? "low"} onChange={(v) => setF({ ...f, risk_level: (v ?? "low") as Project["risk_level"] })} options={opts(RISK)} /></Field>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Field label="طريقة حساب التقدم" hint="الموزون: مجموع (وزن × تقدم) ÷ مجموع الأوزان للمهام غير الملغاة">
                  <select className="input" value={f.progress_method ?? "weighted_tasks"} onChange={(e) => setF({ ...f, progress_method: e.target.value as Project["progress_method"] })}>
                    <option value="weighted_tasks">موزون من المهام</option><option value="manual">يدوي</option>
                  </select>
                </Field>
                {f.progress_method === "manual" && <Field label="التقدم اليدوي %"><input className="input" type="number" min={0} max={100} value={f.overall_progress ?? 0} onChange={(e) => setF({ ...f, overall_progress: Number(e.target.value) })} /></Field>}
              </div>
              <Field label="وصف إضافي"><textarea className="input" value={f.description ?? ""} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
            </div>
          </details>
        )}
      </div>
    </Modal>
  );
}

// ------------------------------------------------------------------ program
export function ProgramForm({ value, onClose, onSaved }: { value: Partial<Program> & { project_id: string }; onClose: () => void; onSaved: (id: string) => void }) {
  const ops = useOps();
  const toast = useToast();
  const [f, setF] = useState(value);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!f.name?.trim()) return toast("اسم البرنامج مطلوب", "warn");
    setBusy(true);
    const v = {
      project_id: f.project_id, name: f.name.trim(), description: f.description || null, objectives: f.objectives || null, learning_outcomes: f.learning_outcomes || null,
      target_group: f.target_group || null, planned_participants: f.planned_participants ?? null, start_date: f.start_date || null, end_date: f.end_date || null,
      status: f.status ?? "planning", program_owner_role_id: f.program_owner_role_id || null, program_owner_user_id: f.program_owner_user_id || null, weight: f.weight ?? 1,
    };
    const r = f.id ? await sb().from("programs").update(v).eq("id", f.id).select("id").single() : await sb().from("programs").insert(v).select("id").single();
    setBusy(false);
    if (r.error) return toast(r.error.message, "err");
    toast("تم الحفظ ✓"); onSaved(r.data.id);
  };
  return (
    <Modal open onClose={onClose} title={f.id ? `تعديل ${f.program_code}` : "برنامج جديد"} footer={footer(save, onClose, busy)}>
      <div className="grid gap-3">
        <Field label="اسم البرنامج"><input className="input" value={f.name ?? ""} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="الفئة المستهدفة"><input className="input" value={f.target_group ?? ""} onChange={(e) => setF({ ...f, target_group: e.target.value })} /></Field>
        <Field label="الأهداف"><textarea className="input" value={f.objectives ?? ""} onChange={(e) => setF({ ...f, objectives: e.target.value })} /></Field>
        <Field label="مخرجات التعلم"><textarea className="input" value={f.learning_outcomes ?? ""} onChange={(e) => setF({ ...f, learning_outcomes: e.target.value })} /></Field>
        <div className="grid grid-cols-3 gap-3">
          <Field label="البداية"><input type="date" className="input" value={f.start_date ?? ""} onChange={(e) => setF({ ...f, start_date: e.target.value })} /></Field>
          <Field label="النهاية"><input type="date" className="input" value={f.end_date ?? ""} onChange={(e) => setF({ ...f, end_date: e.target.value })} /></Field>
          <Field label="المشاركون المخطط"><input type="number" min={0} className="input" value={f.planned_participants ?? ""} onChange={(e) => setF({ ...f, planned_participants: num(e.target.value) })} /></Field>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <Field label="الحالة"><Pick value={f.status ?? "planning"} onChange={(v) => setF({ ...f, status: (v ?? "planning") as Program["status"] })} options={opts(PROGRAM_STATUS)} /></Field>
          <Field label="مسمى مالك البرنامج"><Pick value={f.program_owner_role_id} onChange={(v) => setF({ ...f, program_owner_role_id: v })} options={ops.titles.map((t) => ({ id: t.id, label: t.name_ar }))} /></Field>
          <Field label="الوزن في تقدم المشروع"><input type="number" min={0.1} step={0.1} className="input" value={f.weight ?? 1} onChange={(e) => setF({ ...f, weight: Number(e.target.value) })} /></Field>
        </div>
        <Field label="الوصف"><textarea className="input" value={f.description ?? ""} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}

// ------------------------------------------------------------------ course
export function CourseForm({ value, onClose, onSaved }: { value: Partial<OpsCourse>; onClose: () => void; onSaved: (id: string) => void }) {
  const ops = useOps();
  const toast = useToast();
  const [f, setF] = useState(value);
  const [sites, setSites] = useState<{ id: string; name: string }[]>([]);
  const [progs, setProgs] = useState<{ id: string; name: string; program_code: string; projects: { project_code: string } | null }[]>([]);
  const [busy, setBusy] = useState(false);
  const pickProgram = !value.program_id;
  useEffect(() => {
    sb().from("sites").select("id,name").is("deleted_at", null).order("name").then(({ data }) => setSites(data ?? []));
    if (pickProgram) sb().from("programs").select("id,name,program_code,projects(project_code)").is("deleted_at", null).not("status", "in", "(completed,cancelled)").order("created_at", { ascending: false }).then(({ data }) => setProgs((data ?? []) as never));
  }, [pickProgram]);
  const save = async () => {
    if (!f.program_id) return toast("اختر البرنامج الذي يتبعه الكورس", "warn");
    if (!f.name?.trim() || !f.start_date || !f.days) return toast("الاسم وتاريخ البداية وعدد الأيام مطلوبة", "warn");
    setBusy(true);
    const v = {
      name: f.name.trim(), program_id: f.program_id, cohort_name: f.cohort_name || null, course_type: f.course_type || null, start_date: f.start_date,
      days: f.days, location_id: f.location_id || null, planned_participants: f.planned_participants ?? null, teams_count: f.teams_count ?? 1,
      course_coordinator_role_id: f.course_coordinator_role_id || null, coordinator_id: f.coordinator_id || null, trainer_id: f.trainer_id || null,
      notes: f.notes || null, weight: f.weight ?? 1, ...(f.id ? {} : { lifecycle_status: "draft" }),
    };
    const r = f.id ? await sb().from("courses").update(v).eq("id", f.id).select("id").single() : await sb().from("courses").insert(v).select("id").single();
    setBusy(false);
    if (r.error) return toast(r.error.message, "err");
    toast("تم الحفظ ✓"); onSaved(r.data.id);
  };
  return (
    <Modal open onClose={onClose} title={f.id ? `تعديل ${f.course_code}` : "كورس / دفعة جديدة"} footer={footer(save, onClose, busy)}>
      <div className="grid gap-3">
        {pickProgram && <Field label="البرنامج"><Pick value={f.program_id} onChange={(v) => setF({ ...f, program_id: v })} options={progs.map((g) => ({ id: g.id, label: `${g.name} · ${g.program_code}${g.projects ? ` · ${g.projects.project_code}` : ""}` }))} empty="— اختر —" /></Field>}
        <Field label="اسم الكورس"><input className="input" value={f.name ?? ""} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="اسم الدفعة"><input className="input" value={f.cohort_name ?? ""} onChange={(e) => setF({ ...f, cohort_name: e.target.value })} /></Field>
          <Field label="نوع الكورس"><input className="input" value={f.course_type ?? ""} onChange={(e) => setF({ ...f, course_type: e.target.value })} placeholder="مثال: قيادة، رحلة استكشافية" /></Field>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <Field label="البداية"><input type="date" className="input" value={f.start_date ?? ""} onChange={(e) => setF({ ...f, start_date: e.target.value })} /></Field>
          <Field label="عدد الأيام"><input type="number" min={1} max={60} className="input" value={f.days ?? ""} onChange={(e) => setF({ ...f, days: Number(e.target.value) })} /></Field>
          <Field label="المشاركون المخطط"><input type="number" min={0} className="input" value={f.planned_participants ?? ""} onChange={(e) => setF({ ...f, planned_participants: num(e.target.value) })} /></Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="الموقع"><Pick value={f.location_id} onChange={(v) => setF({ ...f, location_id: v })} options={sites.map((s) => ({ id: s.id, label: s.name }))} empty="— يحدد لاحقًا —" /></Field>
          <Field label="عدد الفرق"><input type="number" min={1} max={20} className="input" value={f.teams_count ?? 1} onChange={(e) => setF({ ...f, teams_count: Number(e.target.value) })} /></Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="مسمى منسق الكورس"><Pick value={f.course_coordinator_role_id} onChange={(v) => setF({ ...f, course_coordinator_role_id: v })} options={ops.titles.map((t) => ({ id: t.id, label: `${t.name_ar} · ${ops.dept(t.department_id)}` }))} /></Field>
          <Field label="المنسق (اختياري)"><Pick value={f.coordinator_id} onChange={(v) => setF({ ...f, coordinator_id: v })} options={ops.people.filter((p) => p.active).map((p) => ({ id: p.id, label: p.full_name }))} empty="— يحدد لاحقًا —" /></Field>
        </div>
        <Field label="المدرب الرئيسي (لتطبيق الميدان)"><Pick value={f.trainer_id} onChange={(v) => setF({ ...f, trainer_id: v })} options={ops.people.filter((p) => p.active && p.role === "trainer").map((p) => ({ id: p.id, label: p.full_name }))} empty="— يحدد لاحقًا —" /></Field>
        <Field label="ملاحظات"><textarea className="input" value={f.notes ?? ""} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}

// ------------------------------------------------------------------ task
export function TaskForm({ value, onClose, onSaved }: { value: Partial<Task>; onClose: () => void; onSaved: (id: string) => void }) {
  const ops = useOps();
  const toast = useToast();
  const [f, setF] = useState<Partial<Task>>({ workstream: "delivery", priority: "medium", status: "not_started", weight: 1, ...value });
  const [projects, setProjects] = useState<{ id: string; project_code: string; project_name: string }[]>([]);
  const [courses, setCourses] = useState<{ id: string; course_code: string; name: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const full = ops.can("tasks.edit_all") || !f.id;
  useEffect(() => { sb().from("projects").select("id,project_code,project_name").is("deleted_at", null).order("created_at", { ascending: false }).limit(200).then(({ data }) => setProjects(data ?? [])); }, []);
  useEffect(() => {
    if (!f.project_id) return setCourses([]);
    sb().from("courses").select("id,course_code,name").eq("project_id", f.project_id).order("start_date").then(({ data }) => setCourses(data ?? []));
  }, [f.project_id]);
  const save = async () => {
    if (!f.title?.trim()) return toast("عنوان المهمة مطلوب", "warn");
    if (f.workstream === "delivery" && !f.project_id) return toast("مهام التشغيل تتبع مشروعًا", "warn");
    if (f.status === "blocked" && !f.blocker_description?.trim()) return toast("اكتب سبب التوقف", "warn");
    setBusy(true);
    const v: Record<string, unknown> = {
      title: f.title.trim(), description: f.description || null, workstream: f.workstream,
      project_id: f.workstream === "delivery" ? f.project_id : null, course_id: f.workstream === "delivery" ? f.course_id || null : null,
      program_id: f.workstream === "delivery" && !f.course_id ? f.program_id || null : null,
      development_initiative_id: f.workstream === "internal_development" ? f.development_initiative_id || null : null,
      parent_task_id: f.parent_task_id || null, department_id: f.department_id || null, responsible_role_id: f.responsible_role_id || null,
      assignee_user_id: f.assignee_user_id || null, reviewer_role_id: f.reviewer_role_id || null, priority: f.priority, weight: f.weight ?? 1,
      start_date: f.start_date || null, due_date: f.due_date || null, next_action: f.next_action || null, requires_approval: !!f.requires_approval,
      status: f.status, blocker_description: f.blocker_description || null, status_reason: f.id ? "تعديل بيانات المهمة" : "إنشاء يدوي",
    };
    if (!full) for (const k of ["title", "workstream", "development_initiative_id", "project_id", "course_id", "program_id", "priority", "weight", "start_date", "due_date", "requires_approval", "parent_task_id"]) delete v[k];
    const r = f.id ? await sb().from("tasks").update(v).eq("id", f.id).select("id").single() : await sb().from("tasks").insert(v).select("id").single();
    setBusy(false);
    if (r.error) return toast(r.error.message, "err");
    toast("تم الحفظ ✓"); onSaved(r.data.id);
  };
  return (
    <Modal open onClose={onClose} title={f.id ? `تعديل ${f.task_code}` : "مهمة جديدة"} footer={footer(save, onClose, busy)}>
      <div className="grid gap-3">
        <Field label="العنوان"><input className="input" disabled={!full} value={f.title ?? ""} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
        {!f.id && !value.project_id && !value.parent_task_id && !value.development_initiative_id && (
          <Field label="المسار"><Pick value={f.workstream} onChange={(v) => setF({ ...f, workstream: (v ?? "delivery") as Task["workstream"] })} options={opts(WORKSTREAM).filter((o) => o.id !== "internal_development")} /></Field>
        )}
        {f.workstream === "delivery" && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="المشروع"><Pick value={f.project_id} onChange={(v) => setF({ ...f, project_id: v, course_id: null })} options={projects.map((p) => ({ id: p.id, label: `${p.project_code} · ${p.project_name}` }))} empty="— اختر —" className="input disabled:opacity-60" /></Field>
            <Field label="الكورس (اختياري)"><Pick value={f.course_id} onChange={(v) => setF({ ...f, course_id: v })} options={courses.map((c) => ({ id: c.id, label: `${c.course_code} · ${c.name}` }))} empty="— مستوى المشروع —" /></Field>
          </div>
        )}
        <Field label="الوصف"><textarea className="input" value={f.description ?? ""} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="القسم المسؤول"><Pick value={f.department_id} onChange={(v) => setF({ ...f, department_id: v, responsible_role_id: null })} options={ops.deptOptions(f.department_id)} /></Field>
          <Field label="المسمى المسؤول"><Pick value={f.responsible_role_id} onChange={(v) => setF({ ...f, responsible_role_id: v })} options={ops.titles.filter((t) => !f.department_id || t.department_id === f.department_id).map((t) => ({ id: t.id, label: t.name_ar }))} /></Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="الشخص المسؤول"><Pick value={f.assignee_user_id} onChange={(v) => setF({ ...f, assignee_user_id: v })} options={ops.people.filter((p) => p.active && p.ops_role_id && (!f.department_id || !p.department_id || p.department_id === f.department_id)).map((p) => ({ id: p.id, label: p.full_name }))} empty="— غير معيّن —" /></Field>
          <Field label="مسمى المراجع"><Pick value={f.reviewer_role_id} onChange={(v) => setF({ ...f, reviewer_role_id: v })} options={ops.titles.map((t) => ({ id: t.id, label: t.name_ar }))} /></Field>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <Field label="البداية"><input type="date" className="input" disabled={!full} value={f.start_date ?? ""} onChange={(e) => setF({ ...f, start_date: e.target.value })} /></Field>
          <Field label="الاستحقاق"><input type="date" className="input" disabled={!full} value={f.due_date ?? ""} onChange={(e) => setF({ ...f, due_date: e.target.value })} /></Field>
          <Field label="الوزن"><input type="number" min={0.1} step={0.1} className="input" disabled={!full} value={f.weight ?? 1} onChange={(e) => setF({ ...f, weight: Number(e.target.value) })} /></Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="الأولوية"><Pick value={f.priority} onChange={(v) => setF({ ...f, priority: (v ?? "medium") as Priority })} options={opts(PRIORITY)} /></Field>
          <Field label="الحالة"><Pick value={f.status} onChange={(v) => setF({ ...f, status: (v ?? "not_started") as Task["status"] })} options={opts(TASK_STATUS)} /></Field>
        </div>
        {f.status === "blocked" && <Field label="سبب التوقف"><input className="input" value={f.blocker_description ?? ""} onChange={(e) => setF({ ...f, blocker_description: e.target.value })} /></Field>}
        <Field label="الخطوة التالية"><input className="input" value={f.next_action ?? ""} onChange={(e) => setF({ ...f, next_action: e.target.value })} /></Field>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!f.requires_approval} onChange={(e) => setF({ ...f, requires_approval: e.target.checked })} /> تحتاج اعتمادًا بعد الإنجاز</label>
      </div>
    </Modal>
  );
}
