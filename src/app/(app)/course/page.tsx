"use client";
import Link from "next/link";
import { Bus, ClipboardList, FileText, Pencil, BarChart3, Users, Award } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { useCached, useQueryParam } from "@/lib/hooks";
import { sb } from "@/lib/supabase";
import type { Course, EquipmentOrder, FirstImpression, Participant, Profile, Report, TeamDay } from "@/lib/types";
import { courseProgress } from "@/lib/progress";
import { Badge, DayDots, PageHeader } from "@/components/ui";
import { CompassRose, EmptyState, Spinner } from "@/components/brand";
import { fmtDate } from "@/lib/format";
import { STATUS_LABELS } from "@/lib/constants";
import { FieldActions } from "@/components/ops/field";

export default function CourseHub() {
  const id = useQueryParam("id");
  const { profile } = useAuth();
  const course = useCached<Course>(id ? "course:" + id : null, () => sb().from("courses").select("*").eq("id", id!).single());
  const parts = useCached<Participant[]>(id ? "parts:" + id : null, () => sb().from("participants").select("*").eq("course_id", id!).order("team").order("full_name"));
  const teamDays = useCached<TeamDay[]>(id ? "team_days:" + id : null, () => sb().from("team_days").select("*").eq("course_id", id!), { table: "team_days", pk: ["course_id", "team", "day"], filter: (r) => r.course_id === id });
  const order = useCached<EquipmentOrder[]>(id ? "order-of:" + id : null, () => sb().from("equipment_orders").select("*").eq("course_id", id!), { table: "equipment_orders", pk: ["id"], filter: (r) => r.course_id === id });
  const people = useCached<Profile[]>("profiles", () => sb().from("profiles").select("*"));
  const fi = useCached<FirstImpression[]>(id ? "fi:" + id : null, () => sb().from("first_impressions").select("*").eq("course_id", id!), { table: "first_impressions", pk: ["participant_id"], filter: (r) => r.course_id === id });
  const reps = useCached<Report[]>(id ? "reports:" + id : null, () => sb().from("reports").select("*").eq("course_id", id!), { table: "reports", pk: ["participant_id"], filter: (r) => r.course_id === id });

  if (!id) return null;
  if (course.error) return <EmptyState title="تعذّر فتح الدورة" hint={course.error} />;
  if (!course.data) return <Spinner />;
  const c = course.data;
  const ps = parts.data ?? [];
  const p = courseProgress(c, teamDays.data ?? []);
  const o = order.data?.[0];
  const name = (uid: string | null) => people.data?.find((x) => x.id === uid)?.full_name ?? "—";
  const role = profile?.role;
  const isTrainer = role === "admin" || c.trainer_id === profile?.id;
  const approved = (reps.data ?? []).filter((r) => r.status === "approved").length;

  return (
    <div className="space-y-4">
      <PageHeader
        title={c.name}
        subtitle={`مجموعة ${c.group_number || "—"} · ${fmtDate(c.start_date)} · ${c.days} أيام`}
        back="/courses"
        actions={(role === "admin" || !!profile?.ops_role_id) && (
          <div className="flex gap-2">
            <Link href={`/ops/course?id=${c.id}`} className="btn-ghost btn-sm">إدارة الكورس</Link>
            {role === "admin" && <Link href={`/courses/edit?id=${c.id}`} className="btn-ghost btn-sm"><Pencil className="h-4 w-4" /> تعديل</Link>}
          </div>
        )}
      />

      <div className="topo-dark relative overflow-hidden rounded-card p-4 text-white">
        <CompassRose accent={false} className="absolute -bottom-6 -left-6 h-28 w-28 text-white/10" />
        <div className="grid grid-cols-3 gap-2 text-center">
          <div><div className="text-2xl font-bold">{ps.length}</div><div className="text-xs text-sand">مشارك</div></div>
          <div><div className="text-2xl font-bold">{p.current ?? "—"}</div><div className="text-xs text-sand">اليوم الحالي</div></div>
          <div><div className="text-2xl font-bold">{p.completed}/{p.total}</div><div className="text-xs text-sand">أيام مُقيّمة</div></div>
        </div>
        <div className="mt-3 text-xs text-sand">المدرب: {name(c.trainer_id)} · مشرف الباص: {name(c.bus_supervisor_id)}</div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {(role === "admin" || c.bus_supervisor_id === profile?.id || isTrainer) && (
          <Tile href={`/impressions?course=${c.id}`} icon={<Bus className="h-6 w-6" />} label="الانطباع الأول" sub={`${fi.data?.length ?? 0}/${ps.length}`} />
        )}
        {(role === "admin" || role === "warehouse" || isTrainer) && (
          <Tile href={o ? `/order?id=${o.id}` : `/order?course=${c.id}`} icon={<ClipboardList className="h-6 w-6" />} label="المعدات" sub={o ? STATUS_LABELS[o.status] : "لم تُصرف بعد"} />
        )}
        {isTrainer && <Tile href={`/final-reports?course=${c.id}`} icon={<Award className="h-6 w-6" />} label="التقارير النهائية" sub={`${approved}/${ps.length} معتمد`} />}
        {role === "admin" && <Tile href={`/reports/course?id=${c.id}`} icon={<BarChart3 className="h-6 w-6" />} label="ملخص الدورة" sub="تقارير وتصدير" />}
      </div>

      {(isTrainer || c.bus_supervisor_id === profile?.id) && <FieldActions courseId={c.id} lead={isTrainer} />}

      {isTrainer && (
        <div className="card p-4">
          <h2 className="mb-3 font-bold text-navy">التقييم اليومي</h2>
          <div className="space-y-3">
            {p.teams.map((t) => (
              <div key={t.team} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-sand-light/60 p-3">
                <div>
                  <div className="font-semibold">الفريق {t.team}</div>
                  <div className="text-xs text-muted">{ps.filter((x) => x.team === t.team).length} مشاركين</div>
                </div>
                <DayDots days={c.days} done={t.done} current={p.current} />
                <Link href={`/evaluate?course=${c.id}&team=${t.team}`} className="btn-primary btn-sm">قيّم الفريق</Link>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="card p-4">
        <h2 className="mb-3 flex items-center gap-2 font-bold text-navy"><Users className="h-5 w-5" /> المشاركون</h2>
        {Array.from({ length: c.teams_count }, (_, i) => i + 1).map((t) => (
          <div key={t} className="mb-3">
            <div className="mb-1 text-xs font-bold text-desert">الفريق {t}</div>
            <ul className="divide-y divide-sand">
              {ps.filter((x) => x.team === t).map((x) => {
                const r = reps.data?.find((rr) => rr.participant_id === x.id);
                return (
                  <li key={x.id} className="flex items-center justify-between py-2 text-sm">
                    <span>{x.full_name}</span>
                    {r?.status === "approved" ? <Badge tone="forest"><FileText className="h-3 w-3" /> التقرير جاهز</Badge> : <span className="text-xs text-muted" dir="ltr">{x.phone}</span>}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
    </div>
  );
}

function Tile({ href, icon, label, sub }: { href: string; icon: React.ReactNode; label: string; sub: string }) {
  return (
    <Link href={href} className="card flex flex-col gap-2 p-4">
      <span className="w-fit rounded-2xl bg-desert/15 p-2.5 text-desert">{icon}</span>
      <span className="font-bold text-navy">{label}</span>
      <span className="text-xs text-muted">{sub}</span>
    </Link>
  );
}
