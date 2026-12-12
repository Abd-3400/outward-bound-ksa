"use client";
import { useState } from "react";
import Link from "next/link";
import { CalendarCheck, Plus, Search, ShieldCheck, ShieldX, Users } from "lucide-react";
import { sb } from "@/lib/supabase";
import { likeQ, useLoad, useOps } from "@/lib/ops/data";
import type { AttendanceRecord, CourseParticipantV, OpsCourse, ParticipantGroup, ParticipantProfile, RegistrationStatus } from "@/lib/ops/types";
import { ASSESS, ATTENDANCE, CONSENT, DAY_ATTENDANCE, REGISTRATION, todayRiyadh } from "@/lib/ops/labels";
import { Field, Modal, useToast } from "@/components/ui";
import { Spinner } from "@/components/brand";
import { Confirm, Empty, Pick, Pill, Tabs, fmtD } from "../ui";

const addDays = (d: string, n: number) => { const x = new Date(d + "T00:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

export function Participants({ course }: { course: OpsCourse }) {
  const ops = useOps();
  const manage = ops.can("participants.manage");
  const [tab, setTab] = useState<"list" | "groups" | "attendance">("list");
  const list = useLoad<CourseParticipantV[]>(() => sb().from("course_participants_v").select("*").eq("course_id", course.id).order("full_name"), [course.id]);
  const groups = useLoad<ParticipantGroup[]>(() => sb().from("participant_groups").select("*").eq("course_id", course.id).order("group_name"), [course.id]);
  if (!list.data || !groups.data) return <Spinner />;
  const active = list.data.filter((p) => !["withdrawn", "cancelled"].includes(p.registration_status));
  const reload = () => { void list.reload(); void groups.reload(); };
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span className="flex items-center gap-1"><Users className="h-4 w-4" /> <b>{active.length}</b> مشارك نشط{course.planned_participants ? ` من ${course.planned_participants} مخطط` : ""}</span>
        {course.planned_participants != null && active.length > course.planned_participants && <span className="text-xs font-bold text-warn">يتجاوز العدد المخطط</span>}
        <span className="text-xs text-muted">{active.filter((p) => p.registration_status === "confirmed").length} مؤكد · {active.filter((p) => p.consent_status === "given").length} موافقة مستلمة · {active.filter((p) => p.has_emergency_contact).length} لديهم جهة طوارئ</span>
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[{ key: "list", label: "التسجيل", count: active.length }, { key: "groups", label: "المجموعات", count: groups.data.length }, { key: "attendance", label: "الحضور" }]} />
      {tab === "list" && <Enrolments course={course} rows={list.data} groups={groups.data} manage={manage} onChange={reload} />}
      {tab === "groups" && <Groups course={course} groups={groups.data} rows={active} manage={manage} onChange={reload} />}
      {tab === "attendance" && <Attendance course={course} rows={active} />}
    </div>
  );
}

function Enrolments({ course, rows, groups, manage, onChange }: { course: OpsCourse; rows: CourseParticipantV[]; groups: ParticipantGroup[]; manage: boolean; onChange: () => void }) {
  const ops = useOps();
  const toast = useToast();
  const [adding, setAdding] = useState(false);
  const [status, setStatus] = useState("active");
  const upd = async (id: string, patch: Record<string, unknown>) => {
    const { error } = await sb().from("participants").update(patch).eq("id", id);
    if (error) return toast(error.message, "err");
    onChange();
  };
  const shown = rows.filter((p) => status === "" || (status === "active" ? !["withdrawn", "cancelled"].includes(p.registration_status) : p.registration_status === status));
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <select className="input h-9 w-auto text-sm" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="حالة التسجيل">
          <option value="active">النشطون</option><option value="">الكل</option>{(Object.keys(REGISTRATION) as RegistrationStatus[]).map((k) => <option key={k} value={k}>{REGISTRATION[k].label}</option>)}
        </select>
        {manage && <button className="btn-primary btn-sm ms-auto" onClick={() => setAdding(true)}><Plus className="h-4 w-4" /> تسجيل مشارك</button>}
      </div>
      {!shown.length ? <Empty title="لا يوجد مشاركون" hint={manage ? "سجّل مشاركًا من قاعدة المشاركين أو أضف مشاركًا جديدًا." : undefined} /> : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[900px] text-sm">
            <thead className="bg-sand/60 text-xs text-ink/70"><tr><th className="p-2 text-start">المشارك</th><th className="p-2">التسجيل</th><th className="p-2">المجموعة</th><th className="p-2">الموافقة</th><th className="p-2">طوارئ</th><th className="p-2">التقييم القبلي/البعدي</th><th className="p-2">الحضور</th></tr></thead>
            <tbody className="divide-y divide-sand">
              {shown.map((p) => (
                <tr key={p.id}>
                  <td className="p-2">{p.profile_id && ops.can("participants.view") ? <Link className="font-semibold hover:underline" href={`/ops/participant?id=${p.profile_id}`}>{p.full_name}</Link> : <b>{p.full_name}</b>}
                    <div className="text-[11px] text-muted"><span dir="ltr">{p.participant_code ?? "من تطبيق الميدان"}</span>{p.organization ? ` · ${p.organization}` : ""}</div></td>
                  <td className="p-2 text-center">{manage ? <select className="input h-8 py-0 text-xs" value={p.registration_status} onChange={(e) => upd(p.id, { registration_status: e.target.value })} aria-label="التسجيل">{(Object.keys(REGISTRATION) as RegistrationStatus[]).map((k) => <option key={k} value={k}>{REGISTRATION[k].label}</option>)}</select> : <Pill map={REGISTRATION} value={p.registration_status} />}</td>
                  <td className="p-2 text-center">{manage ? <Pick className="input h-8 py-0 text-xs" value={p.group_id} onChange={(v) => upd(p.id, { group_id: v })} options={groups.map((g) => ({ id: g.id, label: g.group_name }))} /> : p.group_name ?? `فريق ${p.team}`}</td>
                  <td className="p-2 text-center">{manage ? <select className="input h-8 py-0 text-xs" value={p.consent_status} onChange={(e) => upd(p.id, { consent_status: e.target.value })} aria-label="الموافقة">{Object.entries(CONSENT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select> : CONSENT[p.consent_status]}</td>
                  <td className="p-2 text-center">{p.has_emergency_contact == null ? <span className="text-xs text-muted">—</span> : p.has_emergency_contact ? <ShieldCheck className="mx-auto h-4 w-4 text-forest" aria-label="مسجلة" /> : <ShieldX className="mx-auto h-4 w-4 text-danger" aria-label="غير مسجلة" />}</td>
                  <td className="p-2 text-center text-xs">{manage ? <div className="flex justify-center gap-1">
                    <select className="input h-8 py-0 text-xs" value={p.pre_assessment_status} onChange={(e) => upd(p.id, { pre_assessment_status: e.target.value })} aria-label="القبلي">{Object.entries(ASSESS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
                    <select className="input h-8 py-0 text-xs" value={p.post_assessment_status} onChange={(e) => upd(p.id, { post_assessment_status: e.target.value })} aria-label="البعدي">{Object.entries(ASSESS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
                  </div> : `${ASSESS[p.pre_assessment_status]} / ${ASSESS[p.post_assessment_status]}`}</td>
                  <td className="p-2 text-center text-xs">{ATTENDANCE[p.attendance_status]}<div className="text-muted">{p.days_present} حضور · {p.days_absent} غياب</div></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {adding && <Enrol course={course} existing={rows} onClose={() => setAdding(false)} onDone={() => { setAdding(false); onChange(); }} />}
    </div>
  );
}

function Enrol({ course, existing, onClose, onDone }: { course: OpsCourse; existing: CourseParticipantV[]; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [q, setQ] = useState("");
  const [nw, setNw] = useState<Partial<ParticipantProfile> | null>(null);
  const found = useLoad<ParticipantProfile[]>(() => q.trim().length < 2 ? Promise.resolve({ data: [], error: null })
    : sb().from("participant_profiles").select("*").eq("status", "active").or(`full_name.ilike.${likeQ(q)},phone.ilike.${likeQ(q)},participant_code.ilike.${likeQ(q)}`).limit(10), [q]);
  const enrolled = new Set(existing.map((e) => e.profile_id));
  const enrol = async (profile_id: string) => {
    const { error } = await sb().from("participants").insert({ course_id: course.id, profile_id, full_name: "", registration_status: "registered" });
    if (error) return toast(error.message.includes("participants_course_profile_uq") ? "المشارك مسجل في هذا الكورس" : error.message, "err");
    toast("تم التسجيل ✓"); onDone();
  };
  const createAndEnrol = async () => {
    if (!nw?.full_name?.trim()) return toast("الاسم مطلوب", "warn");
    const { data, error } = await sb().from("participant_profiles").insert({ full_name: nw.full_name.trim(), phone: nw.phone?.trim() || null, email: nw.email?.trim() || null, organization: nw.organization?.trim() || null }).select("id").single();
    if (error) return toast(error.message.includes("participant_profiles_phone_uq") ? "يوجد مشارك بنفس رقم الجوال — ابحث عنه وسجّله" : error.message, "err");
    await enrol(data.id);
  };
  return (
    <Modal open onClose={onClose} title={`تسجيل مشارك في ${course.name}`}>
      {!nw ? (
        <div className="space-y-3">
          <div className="relative"><Search className="pointer-events-none absolute start-3 top-3 h-4 w-4 text-muted" /><input className="input ps-9" autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="ابحث بالاسم أو الجوال أو الكود" /></div>
          <ul className="divide-y divide-sand text-sm">
            {(found.data ?? []).map((p) => (
              <li key={p.id} className="flex items-center gap-2 py-2"><b>{p.full_name}</b><span className="text-xs text-muted" dir="ltr">{p.participant_code} · {p.phone ?? ""}</span>
                {enrolled.has(p.id) ? <span className="ms-auto text-xs text-muted">مسجل</span> : <button className="btn-primary btn-sm ms-auto" onClick={() => enrol(p.id)}>تسجيل</button>}</li>
            ))}
          </ul>
          {q.trim().length >= 2 && !found.loading && !found.data?.length && <p className="text-sm text-muted">لا نتائج.</p>}
          <button className="btn-ghost w-full" onClick={() => setNw({ full_name: q })}><Plus className="h-4 w-4" /> مشارك جديد</button>
        </div>
      ) : (
        <div className="grid gap-3">
          <Field label="الاسم الكامل"><input className="input" value={nw.full_name ?? ""} onChange={(e) => setNw({ ...nw, full_name: e.target.value })} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="الجوال"><input className="input" dir="ltr" value={nw.phone ?? ""} onChange={(e) => setNw({ ...nw, phone: e.target.value })} /></Field>
            <Field label="البريد"><input className="input" dir="ltr" value={nw.email ?? ""} onChange={(e) => setNw({ ...nw, email: e.target.value })} /></Field>
          </div>
          <Field label="الجهة"><input className="input" value={nw.organization ?? ""} onChange={(e) => setNw({ ...nw, organization: e.target.value })} /></Field>
          <p className="text-xs text-muted">بيانات الطوارئ والمتطلبات الخاصة تُسجّل من ملف المشارك لمن لديه صلاحية البيانات الحساسة.</p>
          <div className="flex gap-2"><button className="btn-primary flex-1" onClick={createAndEnrol}>إنشاء وتسجيل</button><button className="btn-ghost" onClick={() => setNw(null)}>رجوع</button></div>
        </div>
      )}
    </Modal>
  );
}

function Groups({ course, groups, rows, manage, onChange }: { course: OpsCourse; groups: ParticipantGroup[]; rows: CourseParticipantV[]; manage: boolean; onChange: () => void }) {
  const toast = useToast();
  const [edit, setEdit] = useState<Partial<ParticipantGroup> | null>(null);
  const instr = useLoad<{ instructor_id: string; full_name: string }[]>(() => sb().from("course_instructors_v").select("instructor_id,full_name").eq("course_id", course.id).in("assignment_status", ["proposed", "confirmed"]), [course.id]);
  const save = async () => {
    if (!edit?.group_name?.trim()) return toast("اسم المجموعة مطلوب", "warn");
    const v = { course_id: course.id, group_name: edit.group_name.trim(), team_number: edit.team_number || null, capacity: edit.capacity || null, group_lead_instructor_id: edit.group_lead_instructor_id || null };
    const { error } = edit.id ? await sb().from("participant_groups").update(v).eq("id", edit.id) : await sb().from("participant_groups").insert(v);
    if (error) return toast(error.message.includes("duplicate") ? "يوجد مجموعة بهذا الاسم" : error.message, "err");
    setEdit(null); onChange();
  };
  const del = async (g: ParticipantGroup) => { const { error } = await sb().from("participant_groups").delete().eq("id", g.id); if (error) toast(error.message, "err"); else onChange(); };
  return (
    <div className="space-y-2">
      {manage && <div className="flex justify-end"><button className="btn-primary btn-sm" onClick={() => setEdit({ team_number: groups.length + 1 })}><Plus className="h-4 w-4" /> مجموعة</button></div>}
      {!groups.length ? <Empty title="لا توجد مجموعات" hint="المجموعة ترتبط برقم الفريق في تطبيق الميدان (التقييم اليومي)." /> : (
        <div className="grid gap-3 md:grid-cols-2">
          {groups.map((g) => {
            const members = rows.filter((p) => p.group_id === g.id);
            return (
              <div key={g.id} className="card p-3">
                <div className="flex items-center gap-2"><b>{g.group_name}</b>{g.team_number && <span className="text-xs text-muted">فريق {g.team_number}</span>}
                  <span className={`text-xs ${g.capacity && members.length >= g.capacity ? "font-bold text-warn" : "text-muted"}`}>{members.length}{g.capacity ? `/${g.capacity}` : ""}</span>
                  {manage && <><button className="btn-ghost btn-sm ms-auto" onClick={() => setEdit(g)}>تعديل</button><Confirm label="حذف" message={`حذف المجموعة «${g.group_name}»؟ لن يُحذف المشاركون.`} onConfirm={() => del(g)} /></>}</div>
                <div className="text-xs text-muted">{g.group_lead_instructor_id ? `قائد المجموعة: ${instr.data?.find((i) => i.instructor_id === g.group_lead_instructor_id)?.full_name ?? "—"}` : "بدون قائد"}</div>
                <div className="mt-1 text-xs">{members.map((m) => m.full_name).join("، ") || "—"}</div>
              </div>
            );
          })}
        </div>
      )}
      {rows.some((p) => !p.group_id) && <p className="text-xs text-muted">{rows.filter((p) => !p.group_id).length} مشارك بدون مجموعة — وزّعهم من تبويب التسجيل.</p>}
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? "تعديل مجموعة" : "مجموعة جديدة"} footer={<><button className="btn-primary flex-1" onClick={save}>حفظ</button><button className="btn-ghost" onClick={() => setEdit(null)}>إلغاء</button></>}>
        {edit && <div className="grid gap-3">
          <Field label="اسم المجموعة"><input className="input" value={edit.group_name ?? ""} onChange={(e) => setEdit({ ...edit, group_name: e.target.value })} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="رقم الفريق (تطبيق الميدان)"><input type="number" min={1} max={20} className="input" value={edit.team_number ?? ""} onChange={(e) => setEdit({ ...edit, team_number: e.target.value ? Number(e.target.value) : null })} /></Field>
            <Field label="السعة"><input type="number" min={1} className="input" value={edit.capacity ?? ""} onChange={(e) => setEdit({ ...edit, capacity: e.target.value ? Number(e.target.value) : null })} /></Field>
          </div>
          <Field label="قائد المجموعة"><Pick value={edit.group_lead_instructor_id} onChange={(v) => setEdit({ ...edit, group_lead_instructor_id: v })} options={(instr.data ?? []).map((i) => ({ id: i.instructor_id, label: i.full_name }))} empty="— من مدربي الكورس —" /></Field>
        </div>}
      </Modal>
    </div>
  );
}

function Attendance({ course, rows }: { course: OpsCourse; rows: CourseParticipantV[] }) {
  const ops = useOps();
  const toast = useToast();
  const days = Array.from({ length: course.days }, (_, i) => addDays(course.start_date, i));
  const today = todayRiyadh();
  const [day, setDay] = useState(days.includes(today) ? today : days[0]);
  const recs = useLoad<AttendanceRecord[]>(() => sb().from("attendance_records").select("*").eq("course_id", course.id).eq("session_date", day), [course.id, day]);
  const can = ops.can("participants.manage");
  const mark = async (participant_id: string, attendance_status: AttendanceRecord["attendance_status"]) => {
    const { error } = await sb().from("attendance_records").upsert({ course_id: course.id, participant_id, session_date: day, attendance_status }, { onConflict: "participant_id,session_date" });
    if (error) return toast(error.message, "err");
    void recs.reload();
  };
  const markAll = async () => {
    const missing = rows.filter((p) => !recs.data?.some((r) => r.participant_id === p.id));
    if (!missing.length) return;
    const { error } = await sb().from("attendance_records").insert(missing.map((p) => ({ course_id: course.id, participant_id: p.id, session_date: day, attendance_status: "present" })));
    if (error) return toast(error.message, "err");
    void recs.reload();
  };
  if (!recs.data) return <Spinner />;
  const by = new Map(recs.data.map((r) => [r.participant_id, r]));
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <CalendarCheck className="h-4 w-4" />
        {days.map((d, i) => <button key={d} className={`btn-sm rounded-xl ${d === day ? "bg-navy text-white" : "btn-ghost"}`} onClick={() => setDay(d)}>اليوم {i + 1} · {fmtD(d)}</button>)}
        {can && rows.length > 0 && <button className="btn-ghost btn-sm ms-auto" onClick={markAll}>تسجيل الباقين حضورًا</button>}
      </div>
      {!rows.length ? <Empty title="لا يوجد مشاركون نشطون" /> : (
        <div className="card divide-y divide-sand">
          {rows.map((p) => {
            const r = by.get(p.id);
            return (
              <div key={p.id} className="flex flex-wrap items-center gap-2 p-2 text-sm">
                <b className="flex-1">{p.full_name}</b>{p.group_name && <span className="text-xs text-muted">{p.group_name}</span>}
                {can ? (Object.keys(DAY_ATTENDANCE) as AttendanceRecord["attendance_status"][]).map((k) => (
                  <button key={k} onClick={() => mark(p.id, k)} className={`rounded-lg border px-2 py-1 text-xs ${r?.attendance_status === k ? "border-navy bg-navy text-white" : "border-sand"}`}>{DAY_ATTENDANCE[k].label}</button>
                )) : r ? <Pill map={DAY_ATTENDANCE} value={r.attendance_status} /> : <span className="text-xs text-muted">لم يُسجل</span>}
              </div>
            );
          })}
        </div>
      )}
      <p className="text-xs text-muted">مدربو الكورس يسجلون الحضور أيضًا من تطبيق الميدان. التسجيل محصور بأيام الكورس.</p>
    </div>
  );
}

