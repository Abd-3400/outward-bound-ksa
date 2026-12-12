"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { Lock, Save } from "lucide-react";
import { sb } from "@/lib/supabase";
import { useQueryParam } from "@/lib/hooks";
import { useLoad, useOps } from "@/lib/ops/data";
import type { CourseParticipantV, ParticipantProfile, ParticipantSensitive } from "@/lib/ops/types";
import { ATTENDANCE, CONSENT, PRIVACY, REGISTRATION } from "@/lib/ops/labels";
import { Field, PageHeader, useToast } from "@/components/ui";
import { Spinner } from "@/components/brand";
import { Crumbs, Empty, Pill, fmtD } from "@/components/ops/ui";
import { ParticipantForm } from "@/components/ops/people";

type Enrol = CourseParticipantV & { courses: { course_code: string; name: string; start_date: string } | null };

export default function ParticipantPage() {
  const id = useQueryParam("id");
  const ops = useOps();
  const [editing, setEditing] = useState(false);
  const p = useLoad<ParticipantProfile>(() => sb().from("participant_profiles").select("*").eq("id", id!).single(), [id]);
  const en = useLoad<Enrol[]>(() => sb().from("course_participants_v").select("*, courses(course_code,name,start_date)").eq("profile_id", id!) as never, [id]);
  if (!id) return null;
  if (p.error) return <Empty title="المشارك غير متاح" hint="قد لا تملك صلاحية عرض المشاركين." />;
  if (!p.data) return <Spinner />;
  const x = p.data;
  return (
    <div className="space-y-4">
      <Crumbs items={[{ label: "التشغيل", href: "/ops" }, { label: "المشاركون", href: "/ops/participants" }, { label: x.participant_code }]} />
      <PageHeader title={x.full_name} subtitle={`${x.participant_code}${x.organization ? ` · ${x.organization}` : ""}`}
        actions={ops.can("participants.manage") && <button className="btn-ghost btn-sm" onClick={() => setEditing(true)}>تعديل</button>} />
      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card grid gap-3 p-4 text-sm sm:grid-cols-2">
          <I k="الجوال" v={x.phone} ltr /><I k="البريد" v={x.email} ltr />
          <I k="الموافقة" v={CONSENT[x.consent_status]} /><I k="سياسة الخصوصية" v={PRIVACY[x.data_privacy_status]} />
          <I k="الحالة" v={x.status === "active" ? "نشط" : "غير نشط"} /><I k="أُضيف" v={fmtD(x.created_at)} />
          {x.notes && <div className="sm:col-span-2"><I k="ملاحظات" v={x.notes} /></div>}
        </div>
        <Sensitive id={x.id} />
      </div>
      <div className="card p-4">
        <h3 className="mb-2 text-sm font-bold">الكورسات</h3>
        {!en.data ? <Spinner /> : !en.data.length ? <p className="text-sm text-muted">لم يُسجل في كورس بعد.</p> : (
          <ul className="divide-y divide-sand text-sm">
            {en.data.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center gap-2 py-2">
                <Link className="font-semibold hover:underline" href={`/ops/course?id=${e.course_id}`}>{e.courses?.name}</Link><span className="text-xs text-muted" dir="ltr">{e.courses?.course_code}</span>
                <span className="text-xs text-muted">{fmtD(e.courses?.start_date)} · {e.group_name ?? `فريق ${e.team}`} · {ATTENDANCE[e.attendance_status]} ({e.days_present} حضور)</span>
                <span className="ms-auto"><Pill map={REGISTRATION} value={e.registration_status} /></span>
              </li>
            ))}
          </ul>
        )}
      </div>
      {editing && <ParticipantForm value={x} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); void p.reload(); void en.reload(); }} />}
    </div>
  );
}

function Sensitive({ id }: { id: string }) {
  const ops = useOps();
  const toast = useToast();
  const allowed = ops.can("participants.view_sensitive");
  const s = useLoad<ParticipantSensitive | null>(() => allowed ? sb().from("participant_sensitive").select("*").eq("participant_id", id).maybeSingle() : Promise.resolve({ data: null, error: null }), [id, allowed]);
  const [f, setF] = useState<Partial<ParticipantSensitive>>({});
  useEffect(() => { if (s.data) setF(s.data); }, [s.data]);
  if (!allowed) return (
    <div className="card flex items-start gap-3 p-4 text-sm text-muted"><Lock className="mt-0.5 h-5 w-5" /><div><b className="text-ink">بيانات الطوارئ والمتطلبات الخاصة مقيدة</b><div>تظهر فقط لمن يملك صلاحية البيانات الحساسة. كل اطلاع أو تعديل مسجل.</div></div></div>
  );
  if (s.loading) return <Spinner />;
  const save = async () => {
    const v = { participant_id: id, emergency_contact_name: f.emergency_contact_name || null, emergency_contact_phone: f.emergency_contact_phone || null, emergency_contact_relation: f.emergency_contact_relation || null, relevant_requirements: f.relevant_requirements || null };
    const { error } = await sb().from("participant_sensitive").upsert(v, { onConflict: "participant_id" });
    if (error) return toast(error.message, "err");
    toast("تم الحفظ ✓"); void s.reload();
  };
  return (
    <div className="card space-y-3 border-desert/40 p-4">
      <h3 className="flex items-center gap-2 text-sm font-bold"><Lock className="h-4 w-4 text-desert" /> بيانات حساسة</h3>
      <div className="grid grid-cols-2 gap-3">
        <Field label="جهة اتصال الطوارئ"><input className="input" value={f.emergency_contact_name ?? ""} onChange={(e) => setF({ ...f, emergency_contact_name: e.target.value })} /></Field>
        <Field label="الصلة"><input className="input" value={f.emergency_contact_relation ?? ""} onChange={(e) => setF({ ...f, emergency_contact_relation: e.target.value })} /></Field>
      </div>
      <Field label="جوال الطوارئ"><input className="input" dir="ltr" value={f.emergency_contact_phone ?? ""} onChange={(e) => setF({ ...f, emergency_contact_phone: e.target.value })} /></Field>
      <Field label="متطلبات خاصة ذات صلة بالتشغيل (بالحد الأدنى اللازم)"><textarea className="input" value={f.relevant_requirements ?? ""} onChange={(e) => setF({ ...f, relevant_requirements: e.target.value })} /></Field>
      <button className="btn-primary w-full" onClick={save}><Save className="h-4 w-4" /> حفظ</button>
    </div>
  );
}
function I({ k, v, ltr }: { k: string; v: string | null | undefined; ltr?: boolean }) {
  return <div><div className="text-xs text-muted">{k}</div><div className="whitespace-pre-wrap" dir={ltr ? "ltr" : undefined}>{v || "—"}</div></div>;
}
