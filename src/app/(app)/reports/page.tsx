"use client";
import Link from "next/link";
import { RoleGate } from "@/components/AppShell";
import { useCached } from "@/lib/hooks";
import { sb } from "@/lib/supabase";
import type { Course, Participant, Report } from "@/lib/types";
import { Badge, PageHeader } from "@/components/ui";
import { EmptyState, Spinner } from "@/components/brand";
import { fmtDate } from "@/lib/format";

export default function ReportsPage() {
  return <RoleGate roles={["admin"]}><Reports /></RoleGate>;
}

function Reports() {
  const courses = useCached<Course[]>("courses:all", () => sb().from("courses").select("*").order("start_date", { ascending: false }));
  const parts = useCached<Pick<Participant, "id" | "course_id">[]>("parts:ids", () => sb().from("participants").select("id,course_id"));
  const reps = useCached<Pick<Report, "course_id" | "status" | "sent_at">[]>("reports:status", () => sb().from("reports").select("course_id,status,sent_at"));
  if (!courses.data) return <Spinner />;
  if (!courses.data.length) return <EmptyState title="لا توجد دورات بعد" />;
  return (
    <div>
      <PageHeader title="التقارير" subtitle="تقرير المعدات وملخص التقييم لكل دورة" />
      <div className="card overflow-x-auto">
        <table className="w-full min-w-[560px] text-sm">
          <thead className="bg-sand/60 text-xs text-ink/70">
            <tr><th className="p-3 text-start">الدورة</th><th className="p-3">المشاركون</th><th className="p-3">معتمد</th><th className="p-3">أُرسل</th><th className="p-3">بانتظار</th><th className="p-3" /></tr>
          </thead>
          <tbody className="divide-y divide-sand">
            {courses.data.map((c) => {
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
