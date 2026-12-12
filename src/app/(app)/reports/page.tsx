"use client";
import { useMemo, useState } from "react";
import Link from "next/link";
import { RoleGate } from "@/components/AppShell";
import { useCached } from "@/lib/hooks";
import { useAuth } from "@/lib/auth";
import { sb } from "@/lib/supabase";
import type { Course, Participant, Profile, Report } from "@/lib/types";
import { Badge, Field, PageHeader } from "@/components/ui";
import { Spinner } from "@/components/brand";
import { ExportButtons } from "@/components/ExportButtons";
import { REPORTS } from "@/lib/reports/doc";
import { fmtDate } from "@/lib/format";

export default function ReportsPage() {
  return <RoleGate roles={["admin", "coordinator"]}><Reports /></RoleGate>;
}

function Reports() {
  const { profile } = useAuth();
  const isAdmin = profile?.role === "admin";
  const courses = useCached<Course[]>("courses:all", () => sb().from("courses").select("*").order("start_date", { ascending: false }));
  const trainers = useCached<Profile[]>("profiles:trainers", () => sb().from("profiles").select("*").eq("role", "trainer").order("full_name"));
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [course, setCourse] = useState("");
  const [trainer, setTrainer] = useState("");
  const [team, setTeam] = useState("");
  const filters = { from, to, course, trainer, team };
  const maxTeams = useMemo(() => {
    const cs = (courses.data ?? []).filter((c) => !course || c.id === course);
    return Math.max(0, ...cs.map((c) => c.teams_count));
  }, [courses.data, course]);
  const list = REPORTS.filter((r) => profile && (r.roles as string[]).includes(profile.role));

  return (
    <div className="space-y-5 pb-10">
      <PageHeader title="تقارير التقييم الميداني" subtitle="صدّر أي تقرير PDF أو Excel حسب الفلاتر" />
      <div className="card grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-5">
        <Field label="من تاريخ"><input type="date" className="input" value={from} onChange={(e) => setFrom(e.target.value)} /></Field>
        <Field label="إلى تاريخ"><input type="date" className="input" value={to} onChange={(e) => setTo(e.target.value)} /></Field>
        <Field label="الدورة">
          <select className="input" value={course} onChange={(e) => { setCourse(e.target.value); setTeam(""); }}>
            <option value="">كل الدورات</option>
            {(courses.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
        <Field label="المدرب">
          <select className="input" value={trainer} onChange={(e) => setTrainer(e.target.value)}>
            <option value="">الكل</option>
            {(trainers.data ?? []).map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}
          </select>
        </Field>
        <Field label="الفريق">
          <select className="input" value={team} onChange={(e) => setTeam(e.target.value)}>
            <option value="">الكل</option>
            {Array.from({ length: maxTeams }, (_, i) => i + 1).map((t) => <option key={t} value={t}>الفريق {t}</option>)}
          </select>
        </Field>
        {(from || to || course || trainer || team) && (
          <button className="btn-ghost btn-sm sm:col-span-2 lg:col-span-5" onClick={() => { setFrom(""); setTo(""); setCourse(""); setTrainer(""); setTeam(""); }}>مسح الفلاتر</button>
        )}
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        {list.map((r) => (
          <div key={r.key} className="card flex flex-col gap-3 p-4">
            <div>
              <div className="font-bold text-navy">{r.title}</div>
              <p className="mt-1 text-sm text-muted">{r.hint}</p>
            </div>
            <div className="mt-auto"><ExportButtons type={r.key} filters={filters} /></div>
          </div>
        ))}
      </div>

      {isAdmin && <CourseTable courses={courses.data} />}
    </div>
  );
}

function CourseTable({ courses }: { courses?: Course[] | null }) {
  const parts = useCached<Pick<Participant, "id" | "course_id">[]>("parts:ids", () => sb().from("participants").select("id,course_id"));
  const reps = useCached<Pick<Report, "course_id" | "status" | "sent_at">[]>("reports:status", () => sb().from("reports").select("course_id,status,sent_at"));
  if (!courses) return <Spinner />;
  if (!courses.length) return null;
  return (
    <div>
      <h2 className="mb-2 font-bold text-navy">التقارير النهائية لكل دورة</h2>
      <div className="card overflow-x-auto">
        <table className="w-full min-w-[560px] text-sm">
          <thead className="bg-sand/60 text-xs text-ink/70">
            <tr><th className="p-3 text-start">الدورة</th><th className="p-3">المشاركون</th><th className="p-3">معتمد</th><th className="p-3">أُرسل</th><th className="p-3">بانتظار</th><th className="p-3" /></tr>
          </thead>
          <tbody className="divide-y divide-sand">
            {courses.map((c) => {
              const n = (parts.data ?? []).filter((p) => p.course_id === c.id).length;
              const rs = (reps.data ?? []).filter((r) => r.course_id === c.id);
              const approved = rs.filter((r) => r.status === "approved").length;
              const sent = rs.filter((r) => r.sent_at).length;
              return (
                <tr key={c.id}>
                  <td className="p-3"><div className="font-semibold">{c.name}</div><div className="text-xs text-muted">{fmtDate(c.start_date)}</div></td>
                  <td className="p-3 text-center">{n}</td>
                  <td className="p-3 text-center">{approved}</td>
                  <td className="p-3 text-center">{sent}</td>
                  <td className="p-3 text-center">{n - sent > 0 ? <Badge tone="desert">{n - sent}</Badge> : <Badge tone="forest">0</Badge>}</td>
                  <td className="p-3"><Link href={`/reports/course?id=${c.id}`} className="btn-ghost btn-sm">عرض</Link></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
