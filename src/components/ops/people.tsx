"use client";
import { useState } from "react";
import { sb } from "@/lib/supabase";
import { useOps } from "@/lib/ops/data";
import type { Instructor, ParticipantProfile } from "@/lib/ops/types";
import { AVAILABILITY, CONSENT, PRIVACY } from "@/lib/ops/labels";
import { Field, Modal, useToast } from "@/components/ui";
import { Pick } from "./ui";

export function ParticipantForm({ value, onClose, onSaved }: { value: Partial<ParticipantProfile>; onClose: () => void; onSaved: (id: string) => void }) {
  const toast = useToast();
  const [f, setF] = useState(value);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!f.full_name?.trim()) return toast("الاسم مطلوب", "warn");
    setBusy(true);
    const v = { full_name: f.full_name.trim(), phone: f.phone?.trim() || null, email: f.email?.trim() || null, organization: f.organization?.trim() || null,
      consent_status: f.consent_status ?? "pending", data_privacy_status: f.data_privacy_status ?? "pending", notes: f.notes || null, status: f.status ?? "active" };
    const r = f.id ? await sb().from("participant_profiles").update(v).eq("id", f.id).select("id").single() : await sb().from("participant_profiles").insert(v).select("id").single();
    setBusy(false);
    if (r.error) return toast(r.error.message.includes("phone_uq") ? "يوجد مشارك بنفس رقم الجوال" : r.error.message.includes("email") ? "البريد غير صحيح" : r.error.message, "err");
    toast("تم الحفظ ✓"); onSaved(r.data.id);
  };
  return (
    <Modal open onClose={onClose} title={f.id ? `تعديل ${f.participant_code}` : "مشارك جديد"} footer={<><button className="btn-primary flex-1" disabled={busy} onClick={save}>حفظ</button><button className="btn-ghost" onClick={onClose}>إلغاء</button></>}>
      <div className="grid gap-3">
        <Field label="الاسم الكامل"><input className="input" value={f.full_name ?? ""} onChange={(e) => setF({ ...f, full_name: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="الجوال"><input className="input" dir="ltr" value={f.phone ?? ""} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
          <Field label="البريد"><input className="input" dir="ltr" value={f.email ?? ""} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        </div>
        <Field label="الجهة"><input className="input" value={f.organization ?? ""} onChange={(e) => setF({ ...f, organization: e.target.value })} /></Field>
        <div className="grid grid-cols-3 gap-3">
          <Field label="الموافقة"><select className="input" value={f.consent_status ?? "pending"} onChange={(e) => setF({ ...f, consent_status: e.target.value as ParticipantProfile["consent_status"] })}>{Object.entries(CONSENT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
          <Field label="سياسة الخصوصية"><select className="input" value={f.data_privacy_status ?? "pending"} onChange={(e) => setF({ ...f, data_privacy_status: e.target.value as ParticipantProfile["data_privacy_status"] })}>{Object.entries(PRIVACY).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
          <Field label="الحالة"><select className="input" value={f.status ?? "active"} onChange={(e) => setF({ ...f, status: e.target.value as "active" | "inactive" })}><option value="active">نشط</option><option value="inactive">غير نشط</option></select></Field>
        </div>
        <Field label="ملاحظات عامة (لا تكتب هنا معلومات صحية)"><textarea className="input" value={f.notes ?? ""} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}

export function InstructorForm({ value, onClose, onSaved }: { value: Partial<Instructor>; onClose: () => void; onSaved: (id: string) => void }) {
  const ops = useOps();
  const toast = useToast();
  const [f, setF] = useState(value);
  const [comp, setComp] = useState((value.competencies ?? []).join("، "));
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!f.full_name?.trim()) return toast("الاسم مطلوب", "warn");
    setBusy(true);
    const v = { full_name: f.full_name.trim(), phone: f.phone?.trim() || null, email: f.email?.trim() || null, profile_id: f.profile_id || null,
      qualifications: f.qualifications || null, competencies: comp.split(/[،,]/).map((x) => x.trim()).filter(Boolean), first_aid_expiry: f.first_aid_expiry || null,
      availability_status: f.availability_status ?? "available", notes: f.notes || null, status: f.status ?? "active", employment_type: f.employment_type ?? "staff" };
    const r = f.id ? await sb().from("instructors").update(v).eq("id", f.id).select("id").single() : await sb().from("instructors").insert(v).select("id").single();
    setBusy(false);
    if (r.error) return toast(r.error.message.includes("profile_id") ? "هذا المستخدم مرتبط بمدرب آخر" : r.error.message, "err");
    toast("تم الحفظ ✓"); onSaved(r.data.id);
  };
  return (
    <Modal open onClose={onClose} title={f.id ? `تعديل ${f.instructor_code}` : "مدرب جديد"} footer={<><button className="btn-primary flex-1" disabled={busy} onClick={save}>حفظ</button><button className="btn-ghost" onClick={onClose}>إلغاء</button></>}>
      <div className="grid gap-3">
        <Field label="الاسم الكامل"><input className="input" value={f.full_name ?? ""} onChange={(e) => setF({ ...f, full_name: e.target.value })} /></Field>
        <Field label="نوع المدرب">
          <div className="grid grid-cols-2 gap-2">
            {([["staff", "موظف دائم"], ["collaborator", "متعاون (حسب الكورس)"]] as const).map(([k, l]) => (
              <button key={k} type="button" onClick={() => setF({ ...f, employment_type: k })}
                className={`rounded-xl border p-2 text-sm font-semibold ${(f.employment_type ?? "staff") === k ? "border-navy bg-navy/10 text-navy" : "border-sand"}`}>{l}</button>
            ))}
          </div>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="الجوال"><input className="input" dir="ltr" value={f.phone ?? ""} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
          <Field label="البريد"><input className="input" dir="ltr" value={f.email ?? ""} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        </div>
        <Field label="حساب المستخدم (إن وُجد)"><Pick value={f.profile_id} onChange={(v) => setF({ ...f, profile_id: v })} options={ops.people.filter((p) => p.active).map((p) => ({ id: p.id, label: p.full_name }))} empty="— بدون حساب —" /></Field>
        <Field label="المؤهلات والشهادات"><textarea className="input" value={f.qualifications ?? ""} onChange={(e) => setF({ ...f, qualifications: e.target.value })} /></Field>
        <Field label="الكفاءات (افصل بفاصلة)"><input className="input" value={comp} onChange={(e) => setComp(e.target.value)} placeholder="تسلق، إسعافات أولية، ملاحة" /></Field>
        <div className="grid grid-cols-3 gap-3">
          <Field label="انتهاء الإسعافات الأولية"><input type="date" className="input" value={f.first_aid_expiry ?? ""} onChange={(e) => setF({ ...f, first_aid_expiry: e.target.value })} /></Field>
          <Field label="التوفر"><select className="input" value={f.availability_status ?? "available"} onChange={(e) => setF({ ...f, availability_status: e.target.value as Instructor["availability_status"] })}>{(Object.keys(AVAILABILITY) as Instructor["availability_status"][]).map((k) => <option key={k} value={k}>{AVAILABILITY[k].label}</option>)}</select></Field>
          <Field label="الحالة"><select className="input" value={f.status ?? "active"} onChange={(e) => setF({ ...f, status: e.target.value as "active" | "inactive" })}><option value="active">نشط</option><option value="inactive">غير نشط</option></select></Field>
        </div>
        <Field label="ملاحظات"><textarea className="input" value={f.notes ?? ""} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
      </div>
    </Modal>
  );
}
