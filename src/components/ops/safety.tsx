"use client";
import { useState } from "react";
import { Plus } from "lucide-react";
import { sb } from "@/lib/supabase";
import { useLoad, useOps } from "@/lib/ops/data";
import { useAuth } from "@/lib/auth";
import { INVESTIGATION, PLAN_STATUS, SEVERITY } from "@/lib/ops/labels";
import { Field, Modal, useToast } from "@/components/ui";
import { Spinner } from "@/components/brand";
import { Confirm, Empty, Pill, fmtD, fmtDT } from "./ui";
import type { ColDef, FieldDef, Row } from "./Registry";
import { FormFields, pill, txt } from "./Registry";
import { courseRef } from "./defs4";
import type { Tone } from "@/lib/ops/labels";

const M = (m: Record<string, { label: string; tone: Tone }>) => m;

export const incidentFields = (scoped: boolean): FieldDef[] => [
  ...(scoped ? [] : [{ key: "course_id", label: "الكورس", type: "ref", ref: courseRef } as FieldDef]),
  { key: "incident_datetime", label: "وقت الحادث", type: "datetime", required: true },
  { key: "incident_type", label: "النوع", type: "ref", required: true, ref: { table: "incident_types", label: "name_ar", select: "id:code,name_ar", order: "sort_order" } },
  { key: "severity", label: "الشدة", type: "select", options: SEVERITY, required: true },
  { key: "location_detail", label: "المكان", type: "text" },
  { key: "description", label: "الوصف", type: "textarea", required: true },
  { key: "immediate_action", label: "الإجراء الفوري", type: "textarea" },
  { key: "persons_involved", label: "الأشخاص المعنيون", type: "textarea", hint: "بيانات حساسة — تظهر فقط لمن لديه صلاحية الحوادث" },
  { key: "restricted_access", label: "مقيد الاطلاع", type: "bool", hint: "يبقى مقيدًا ما لم يقرر مسؤول السلامة غير ذلك" },
];
export const INCIDENT_COLS: ColDef[] = [
  { label: "الحادث", render: (r) => <><div className="font-semibold">{String(r.incident_code ?? "")}</div><div className="text-xs text-muted">{fmtDT(r.incident_datetime as string)}</div></> },
  { label: "النوع", render: (r, x) => <span className="text-xs">{x.ref("incident_type", r.incident_type)}</span> },
  { label: "الشدة", render: (r) => pill(SEVERITY, r.severity) },
  { label: "الوصف", render: (r) => <span className="line-clamp-2 text-xs">{String(r.description)}</span> },
  { label: "المبلّغ", render: (r, x) => <span className="text-xs">{x.person(r.reported_by)}</span> },
  { label: "التحقيق", render: (r) => <span className="whitespace-nowrap">{pill(INVESTIGATION, r.investigation_status)}{r.restricted_access ? <span className="ms-1 text-[10px] text-muted">مقيد</span> : null}</span> },
];

/** Report an incident (allowed to every ops user and to course field staff). */
export function ReportIncident({ courseId, onDone, label = "تبليغ عن حادث" }: { courseId?: string; onDone: (id: string) => void; label?: string }) {
  const toast = useToast();
  const [v, setV] = useState<Row | null>(null);
  const [busy, setBusy] = useState(false);
  const fields = incidentFields(!!courseId);
  const maps = useRefsLite();
  const save = async () => {
    if (!v) return;
    for (const f of fields) if (f.required && (v[f.key] == null || v[f.key] === "")) return toast(`${f.label} مطلوب`, "warn");
    setBusy(true);
    const payload: Row = { ...v, course_id: courseId ?? v.course_id ?? null };
    for (const k of Object.keys(payload)) if (payload[k] === "") payload[k] = null;
    const { data, error } = await sb().from("incidents").insert(payload).select("id").single();
    setBusy(false);
    if (error) return toast(error.message, "err");
    toast("سُجّل الحادث وأُبلغ مسؤولو السلامة ✓"); setV(null); onDone(String(data.id));
  };
  return (
    <>
      <button className="btn-sm rounded-xl bg-danger px-3 py-1.5 text-sm font-semibold text-white" onClick={() => setV({ incident_datetime: new Date().toISOString(), severity: "minor", restricted_access: true })}><Plus className="inline h-4 w-4" /> {label}</button>
      <Modal open={!!v} onClose={() => setV(null)} title={label} footer={<><button className="btn-primary flex-1" disabled={busy} onClick={save}>تسجيل</button><button className="btn-ghost" onClick={() => setV(null)}>إلغاء</button></>}>
        {v && <FormFields fields={fields} value={v} onChange={setV} maps={maps} editing={false} />}
      </Modal>
    </>
  );
}

function useRefsLite() {
  const types = useLoad<{ id: string; name_ar: string }[]>(() => sb().from("incident_types").select("id:code,name_ar").eq("is_active", true).order("sort_order"), []);
  const courses = useLoad<{ id: string; course_code: string; name: string }[]>(() => sb().from("courses").select("id,course_code,name").is("deleted_at", null).order("start_date", { ascending: false }).limit(500), []);
  return {
    incident_type: (types.data ?? []).map((t) => ({ id: t.id, label: t.name_ar })),
    course_id: (courses.data ?? []).map((c) => ({ id: c.id, label: `${c.course_code ?? ""} · ${c.name}` })),
  };
}

// ------------------------------------------------------------------ emergency plans (versioned, approved by a second safety officer)
type Plan = { id: string; plan_version: number; emergency_contacts: string | null; nearest_hospital: string | null; evacuation_procedure: string | null; medical_response_plan: string | null; communication_plan: string | null; approval_status: string; rejection_reason: string | null; approved_by: string | null; approved_at: string | null; created_by: string | null; created_at: string };
const PLAN_FIELDS: FieldDef[] = [
  { key: "emergency_contacts", label: "جهات الاتصال في الطوارئ", type: "textarea", required: true },
  { key: "nearest_hospital", label: "أقرب مستشفى / مركز صحي", type: "text", full: true },
  { key: "evacuation_procedure", label: "إجراءات الإخلاء", type: "textarea", required: true },
  { key: "medical_response_plan", label: "خطة الاستجابة الطبية", type: "textarea", required: true },
  { key: "communication_plan", label: "خطة الاتصال", type: "textarea" },
];
export function EmergencyPlans({ courseId }: { courseId: string }) {
  const ops = useOps();
  const toast = useToast();
  const me = useAuth().profile?.id;
  const list = useLoad<Plan[]>(() => sb().from("emergency_plans").select("*").eq("course_id", courseId).order("plan_version", { ascending: false }), [courseId]);
  const [edit, setEdit] = useState<Row | null>(null);
  const [reject, setReject] = useState<Plan | null>(null);
  const [reason, setReason] = useState("");
  const canManage = ops.can("safety.manage");
  const run = async (q: PromiseLike<{ error: { message: string } | null; data: unknown }>) => {
    const { error, data } = await q;
    if (error) return toast(error.message, "err"), false;
    if (Array.isArray(data) && !data.length) return toast("ليست لديك صلاحية", "err"), false;
    toast("تم ✓"); void list.reload(); return true;
  };
  const save = async () => {
    if (!edit) return;
    const v: Row = {}; for (const f of PLAN_FIELDS) v[f.key] = (edit[f.key] as string)?.trim() || null;
    const ok = await run(edit.id ? sb().from("emergency_plans").update(v).eq("id", edit.id).select("id") : sb().from("emergency_plans").insert({ ...v, course_id: courseId }).select("id"));
    if (ok) setEdit(null);
  };
  if (!list.data) return <Spinner />;
  const cur = list.data[0];
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2"><h3 className="font-bold text-navy">خطة الطوارئ</h3>
        {canManage && <button className="btn-ghost btn-sm ms-auto" onClick={() => setEdit(cur ? { emergency_contacts: cur.emergency_contacts, nearest_hospital: cur.nearest_hospital, evacuation_procedure: cur.evacuation_procedure, medical_response_plan: cur.medical_response_plan, communication_plan: cur.communication_plan } : {})}><Plus className="h-4 w-4" /> {cur ? "إصدار جديد" : "إعداد الخطة"}</button>}
      </div>
      {!list.data.length ? <Empty title="لا توجد خطة طوارئ لهذا الكورس" hint="خطة الطوارئ المعتمدة من عناصر السلامة الحرجة في الجاهزية." /> : list.data.map((p) => (
        <div key={p.id} className={`card p-3 text-sm ${p.approval_status === "superseded" ? "opacity-60" : ""}`}>
          <div className="mb-2 flex flex-wrap items-center gap-2"><b>الإصدار {p.plan_version}</b><Pill map={M(PLAN_STATUS)} value={p.approval_status} />
            <span className="text-xs text-muted">أعدّها {ops.person(p.created_by)} · {fmtD(p.created_at)}{p.approved_at ? ` · اعتمدها ${ops.person(p.approved_by)} ${fmtD(p.approved_at)}` : ""}</span>
            <span className="ms-auto flex gap-1">
              {canManage && ["draft", "rejected"].includes(p.approval_status) && <button className="btn-ghost btn-sm" onClick={() => setEdit({ ...p })}>تعديل</button>}
              {canManage && ["draft", "rejected"].includes(p.approval_status) && <Confirm label="تقديم للاعتماد" message="تقديم الخطة للاعتماد؟" onConfirm={() => void run(sb().from("emergency_plans").update({ approval_status: "submitted" }).eq("id", p.id).select("id"))} />}
              {canManage && p.approval_status === "submitted" && p.created_by !== me && <Confirm label="اعتماد" message="اعتماد خطة الطوارئ؟ سيصبح الإصدار السابق المعتمد «إصدارًا سابقًا»." onConfirm={() => void run(sb().from("emergency_plans").update({ approval_status: "approved" }).eq("id", p.id).select("id"))} className="btn-primary btn-sm" />}
              {canManage && p.approval_status === "submitted" && p.created_by !== me && <button className="btn-ghost btn-sm text-danger" onClick={() => { setReject(p); setReason(""); }}>رفض</button>}
            </span>
          </div>
          {p.approval_status !== "superseded" && <div className="grid gap-2 sm:grid-cols-2">
            {PLAN_FIELDS.map((f) => <div key={f.key}><div className="text-xs text-muted">{f.label}</div><div className="whitespace-pre-wrap">{(p as unknown as Row)[f.key] as string || "—"}</div></div>)}
            {p.rejection_reason && p.approval_status === "rejected" && <div className="text-danger sm:col-span-2">سبب الرفض: {p.rejection_reason}</div>}
          </div>}
        </div>
      ))}
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? "تعديل خطة الطوارئ" : "خطة طوارئ (إصدار جديد)"} footer={<><button className="btn-primary flex-1" onClick={save}>حفظ كمسودة</button><button className="btn-ghost" onClick={() => setEdit(null)}>إلغاء</button></>}>
        {edit && <FormFields fields={PLAN_FIELDS} value={edit} onChange={setEdit} maps={{}} editing={!!edit.id} />}
      </Modal>
      <Modal open={!!reject} onClose={() => setReject(null)} title="رفض خطة الطوارئ" footer={<><button className="btn-primary flex-1" onClick={async () => { if (reject && await run(sb().from("emergency_plans").update({ approval_status: "rejected", rejection_reason: reason }).eq("id", reject.id).select("id"))) setReject(null); }}>رفض</button><button className="btn-ghost" onClick={() => setReject(null)}>إلغاء</button></>}>
        <Field label="سبب الرفض"><textarea className="input" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
      </Modal>
    </div>
  );
}
export { txt };
