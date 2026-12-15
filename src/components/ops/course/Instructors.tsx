"use client";
import { useState } from "react";
import Link from "next/link";
import { AlertTriangle, Megaphone, Plus } from "lucide-react";
import { sb } from "@/lib/supabase";
import { useLoad, useOps } from "@/lib/ops/data";
import type { CourseInstructorV, Instructor, InstructorRole, OpsCourse } from "@/lib/ops/types";
import { ASSIGNMENT, AVAILABILITY, INSTRUCTOR_ROLE } from "@/lib/ops/labels";
import { Field, Modal, useToast } from "@/components/ui";
import { Spinner } from "@/components/brand";
import { Confirm, Empty, Pick, Pill, fmtD } from "../ui";

type Conflict = { course_id: string; course_code: string; course_name: string; start_date: string; days: number; assignment_status: string };

export function Instructors({ course }: { course: OpsCourse }) {
  const ops = useOps();
  const toast = useToast();
  const manage = ops.can("instructors.manage");
  const [adding, setAdding] = useState(false);
  const list = useLoad<CourseInstructorV[]>(() => sb().from("course_instructors_v").select("*").eq("course_id", course.id).order("assigned_role"), [course.id]);
  const enrolled = useLoad<{ id: string }[]>(() => sb().from("participants").select("id", { count: "exact", head: true }).eq("course_id", course.id).not("registration_status", "in", "(withdrawn,cancelled)") as never, [course.id]);
  if (!list.data) return <Spinner />;
  const upd = async (id: string, patch: Record<string, unknown>) => {
    const { error } = await sb().from("course_instructors").update(patch).eq("id", id);
    if (error) return toast(error.message, "err");
    void list.reload();
  };
  const del = async (id: string) => { const { error } = await sb().from("course_instructors").delete().eq("id", id); if (error) toast(error.message, "err"); else void list.reload(); };
  const confirmed = list.data.filter((i) => i.assignment_status === "confirmed");
  const n = enrolled.count ?? 0;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <span><b>{confirmed.length}</b> مدرب مؤكد · {list.data.filter((i) => i.assignment_status === "proposed").length} مقترح</span>
        {confirmed.length > 0 && n > 0 && <span className="text-xs text-muted">النسبة: مدرب لكل {Math.ceil(n / confirmed.length)} مشارك</span>}
        {!confirmed.some((i) => i.assigned_role === "lead") && <span className="text-xs font-bold text-warn">لا يوجد مدرب رئيسي مؤكد</span>}
        {manage && <Link href={`/ops/calls?new=1&course=${course.id}`} className="btn-ghost btn-sm ms-auto"><Megaphone className="h-4 w-4" /> نداء للمتعاونين</Link>}
        {manage && <button className="btn-primary btn-sm" onClick={() => setAdding(true)}><Plus className="h-4 w-4" /> تكليف مدرب</button>}
      </div>
      {!list.data.length ? <Empty title="لم يُكلّف مدربون بعد" /> : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[820px] text-sm">
            <thead className="bg-sand/60 text-xs text-ink/70"><tr><th className="p-2 text-start">المدرب</th><th className="p-2">الدور</th><th className="p-2">التكليف</th><th className="p-2">الإحاطة</th><th className="p-2">التقييم</th><th className="p-2">تنبيهات</th><th className="p-2" /></tr></thead>
            <tbody className="divide-y divide-sand">
              {list.data.map((i) => (
                <tr key={i.id}>
                  <td className="p-2"><Link href={`/ops/instructor?id=${i.instructor_id}`} className="font-semibold hover:underline">{i.full_name}</Link><div className="text-[11px] text-muted" dir="ltr">{i.instructor_code} · {i.phone ?? ""}</div></td>
                  <td className="p-2 text-center">{manage ? <select className="input h-8 py-0 text-xs" value={i.assigned_role} onChange={(e) => upd(i.id, { assigned_role: e.target.value })} aria-label="الدور">{Object.entries(INSTRUCTOR_ROLE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select> : INSTRUCTOR_ROLE[i.assigned_role]}</td>
                  <td className="p-2 text-center">{manage ? <select className="input h-8 py-0 text-xs" value={i.assignment_status} onChange={(e) => upd(i.id, { assignment_status: e.target.value })} aria-label="التكليف">{(Object.keys(ASSIGNMENT) as (keyof typeof ASSIGNMENT)[]).map((k) => <option key={k} value={k}>{ASSIGNMENT[k].label}</option>)}</select> : <Pill map={ASSIGNMENT} value={i.assignment_status} />}</td>
                  <td className="p-2 text-center">{manage ? <input type="checkbox" checked={i.briefing_status === "done"} onChange={(e) => upd(i.id, { briefing_status: e.target.checked ? "done" : "pending" })} aria-label="الإحاطة" /> : i.briefing_status === "done" ? "✓" : "—"}</td>
                  <td className="p-2 text-center">{manage ? <input type="checkbox" checked={i.evaluation_status === "done"} onChange={(e) => upd(i.id, { evaluation_status: e.target.checked ? "done" : "pending" })} aria-label="التقييم" /> : i.evaluation_status === "done" ? "✓" : "—"}</td>
                  <td className="p-2 text-xs">
                    {i.conflicts > 0 && <div className="flex items-center gap-1 font-bold text-danger"><AlertTriangle className="h-3.5 w-3.5" /> تعارض مع {i.conflicts} كورس</div>}
                    {i.first_aid_expires && <div className="text-warn">الإسعافات الأولية تنتهي {fmtD(i.first_aid_expiry)}</div>}
                    {!i.first_aid_expiry && <div className="text-muted">لا يوجد تاريخ إسعافات أولية</div>}
                    {i.availability_status !== "available" && <Pill map={AVAILABILITY} value={i.availability_status} />}
                  </td>
                  <td className="p-2 text-end">{manage && <Confirm label="إزالة" message={`إزالة ${i.full_name} من الكورس؟`} onConfirm={() => del(i.id)} />}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {adding && <Assign course={course} existing={list.data} onClose={() => setAdding(false)} onDone={() => { setAdding(false); void list.reload(); }} />}
    </div>
  );
}

function Assign({ course, existing, onClose, onDone }: { course: OpsCourse; existing: CourseInstructorV[]; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [f, setF] = useState<{ instructor: string | null; role: InstructorRole; status: "proposed" | "confirmed" }>({ instructor: null, role: existing.length ? "assistant" : "lead", status: "proposed" });
  const all = useLoad<Instructor[]>(() => sb().from("instructors").select("*").eq("status", "active").order("full_name"), []);
  const conflicts = useLoad<Conflict[]>(() => f.instructor ? sb().rpc("instructor_conflicts", { p_instructor: f.instructor, p_course: course.id }) : Promise.resolve({ data: [], error: null }), [f.instructor]);
  const taken = new Set(existing.map((e) => e.instructor_id));
  const pick = all.data?.find((i) => i.id === f.instructor);
  const save = async () => {
    if (!f.instructor) return toast("اختر المدرب", "warn");
    const { error } = await sb().from("course_instructors").insert({ course_id: course.id, instructor_id: f.instructor, assigned_role: f.role, assignment_status: f.status });
    if (error) return toast(error.message, "err");
    toast("تم التكليف ✓"); onDone();
  };
  return (
    <Modal open onClose={onClose} title="تكليف مدرب" footer={<><button className="btn-primary flex-1" onClick={save}>تكليف</button><button className="btn-ghost" onClick={onClose}>إلغاء</button></>}>
      <div className="grid gap-3">
        <Field label="المدرب"><Pick value={f.instructor} onChange={(v) => setF({ ...f, instructor: v })} options={(all.data ?? []).filter((i) => !taken.has(i.id)).map((i) => ({ id: i.id, label: `${i.full_name} · ${AVAILABILITY[i.availability_status].label}` }))} empty="— اختر —" /></Field>
        {!all.data?.length && <p className="text-xs text-muted">لا يوجد مدربون في القاعدة. أضفهم من صفحة المدربين.</p>}
        {pick && <div className="rounded-xl bg-sand-light/60 p-2 text-xs">{pick.competencies.length ? `الكفاءات: ${pick.competencies.join("، ")}` : "لا كفاءات مسجلة"}{pick.first_aid_expiry && ` · الإسعافات الأولية حتى ${fmtD(pick.first_aid_expiry)}`}</div>}
        {(conflicts.data ?? []).length > 0 && (
          <div className="rounded-xl bg-danger/5 p-2 text-xs text-danger">
            <b>تعارض في التواريخ:</b>
            <ul>{conflicts.data!.map((c) => <li key={c.course_id}>{c.course_code} · {c.course_name} · {fmtD(c.start_date)} ({c.days} أيام) — {ASSIGNMENT[c.assignment_status as keyof typeof ASSIGNMENT]?.label}</li>)}</ul>
            لا يمكن تأكيد التكليف مع تكليف مؤكد آخر بنفس التواريخ.
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label="الدور"><select className="input" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as InstructorRole })}>{Object.entries(INSTRUCTOR_ROLE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
          <Field label="الحالة"><select className="input" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value as "proposed" | "confirmed" })}><option value="proposed">مقترح</option><option value="confirmed">مؤكد</option></select></Field>
        </div>
      </div>
    </Modal>
  );
}
