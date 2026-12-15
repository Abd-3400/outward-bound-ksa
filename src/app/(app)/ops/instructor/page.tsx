"use client";
import { useState } from "react";
import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { sb } from "@/lib/supabase";
import { useQueryParam } from "@/lib/hooks";
import { useLoad, useOps } from "@/lib/ops/data";
import type { CourseInstructorV, Instructor } from "@/lib/ops/types";
import { ASSIGNMENT, AVAILABILITY, COURSE_STATUS, INSTRUCTOR_ROLE, todayRiyadh } from "@/lib/ops/labels";
import { PageHeader } from "@/components/ui";
import { Spinner } from "@/components/brand";
import { Crumbs, Empty, Pill, fmtD } from "@/components/ops/ui";
import { InstructorForm } from "@/components/ops/people";
import { Scorecard } from "@/components/ops/Scorecard";

export default function InstructorPage() {
  const id = useQueryParam("id");
  const ops = useOps();
  const [editing, setEditing] = useState(false);
  const i = useLoad<Instructor>(() => sb().from("instructors").select("*").eq("id", id!).single(), [id]);
  const a = useLoad<CourseInstructorV[]>(() => sb().from("course_instructors_v").select("*").eq("instructor_id", id!).order("start_date", { ascending: false }), [id]);
  if (!id) return null;
  if (i.error) return <Empty title="المدرب غير متاح" />;
  if (!i.data) return <Spinner />;
  const x = i.data;
  const today = todayRiyadh();
  return (
    <div className="space-y-4">
      <Crumbs items={[{ label: "التشغيل", href: "/ops" }, { label: "المدربون", href: "/ops/instructors" }, { label: x.instructor_code }]} />
      <PageHeader title={x.full_name} subtitle={x.instructor_code} actions={ops.can("instructors.manage") && <button className="btn-ghost btn-sm" onClick={() => setEditing(true)}>تعديل</button>} />
      <div className="flex flex-wrap gap-2"><Pill map={AVAILABILITY} value={x.availability_status} />{x.status === "inactive" && <span className="text-xs text-muted">غير نشط</span>}
        {x.first_aid_expiry && x.first_aid_expiry < today && <span className="flex items-center gap-1 text-xs font-bold text-danger"><AlertTriangle className="h-3.5 w-3.5" /> شهادة الإسعافات الأولية منتهية</span>}</div>
      <div className="card grid gap-3 p-4 text-sm sm:grid-cols-2">
        <I k="الجوال" v={x.phone} /><I k="البريد" v={x.email} />
        <I k="حساب المستخدم" v={x.profile_id ? ops.person(x.profile_id) : null} /><I k="انتهاء الإسعافات الأولية" v={fmtD(x.first_aid_expiry)} />
        <div className="sm:col-span-2"><I k="الكفاءات" v={x.competencies.join("، ")} /></div>
        <div className="sm:col-span-2"><I k="المؤهلات" v={x.qualifications} /></div>
        {x.notes && <div className="sm:col-span-2"><I k="ملاحظات" v={x.notes} /></div>}
      </div>
      <Scorecard instructorId={x.id} name={x.full_name} />
      <div className="card p-4">
        <h3 className="mb-2 text-sm font-bold">التكليفات</h3>
        {!a.data ? <Spinner /> : !a.data.length ? <p className="text-sm text-muted">لا توجد تكليفات.</p> : (
          <ul className="divide-y divide-sand text-sm">
            {a.data.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-2 py-2">
                <Link href={`/ops/course?id=${c.course_id}`} className="font-semibold hover:underline">{c.course_name}</Link><span className="text-xs text-muted" dir="ltr">{c.course_code}</span>
                <span className="text-xs text-muted">{fmtD(c.start_date)} · {c.days} أيام · {INSTRUCTOR_ROLE[c.assigned_role]}</span>
                {c.conflicts > 0 && <span className="text-xs font-bold text-danger">تعارض</span>}
                <span className="ms-auto flex gap-1"><Pill map={ASSIGNMENT} value={c.assignment_status} /><Pill map={COURSE_STATUS} value={c.lifecycle_status} /></span>
              </li>
            ))}
          </ul>
        )}
      </div>
      {editing && <InstructorForm value={x} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); void i.reload(); }} />}
    </div>
  );
}
function I({ k, v }: { k: string; v: string | null | undefined }) {
  return <div><div className="text-xs text-muted">{k}</div><div className="whitespace-pre-wrap">{v || "—"}</div></div>;
}
