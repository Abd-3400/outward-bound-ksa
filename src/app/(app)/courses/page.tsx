"use client";
import Link from "next/link";
import { useState } from "react";
import { Plus, Users, CalendarDays } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { useCached } from "@/lib/hooks";
import { sb } from "@/lib/supabase";
import type { Course, Profile, TeamDay } from "@/lib/types";
import { courseProgress } from "@/lib/progress";
import { Badge, PageHeader } from "@/components/ui";
import { EmptyState, Spinner } from "@/components/brand";
import { fmtDate } from "@/lib/format";

const STATUS: Record<Course["status"], { label: string; tone: "forest" | "muted" | "navy" }> = {
  active: { label: "نشطة", tone: "forest" },
  completed: { label: "مكتملة", tone: "navy" },
  archived: { label: "مؤرشفة", tone: "muted" },
};

export default function CoursesPage() {
  const { profile } = useAuth();
  const [filter, setFilter] = useState<Course["status"] | "all">("active");
  const courses = useCached<Course[]>("courses:all", () => sb().from("courses").select("*").order("start_date", { ascending: false }));
  const people = useCached<Profile[]>("profiles", () => sb().from("profiles").select("*"));
  const teamDays = useCached<TeamDay[]>("team_days:all", () => sb().from("team_days").select("*"), { table: "team_days", pk: ["course_id", "team", "day"] });
  if (!profile) return null;
  const isAdmin = profile.role === "admin";
  let list = courses.data ?? [];
  if (profile.role === "trainer") list = list.filter((c) => c.trainer_id === profile.id);
  if (profile.role === "bus_supervisor") list = list.filter((c) => c.bus_supervisor_id === profile.id);
  if (filter !== "all") list = list.filter((c) => c.status === filter);
  const name = (id: string | null) => people.data?.find((p) => p.id === id)?.full_name ?? "—";

  return (
    <div>
      <PageHeader
        title={isAdmin ? "الكورسات الميدانية" : "دوراتي"}
        subtitle="كل رحلة تبدأ بخطوة"
        actions={isAdmin && <Link href="/courses/edit" className="btn-primary btn-sm"><Plus className="h-4 w-4" /> دورة جديدة</Link>}
      />
      <div className="mb-4 flex gap-2 overflow-x-auto">
        {(["active", "completed", "archived", "all"] as const).map((f) => (
          <button key={f} onClick={() => setFilter(f)} className={`chip ${filter === f ? "bg-navy text-white" : "bg-white text-ink"}`}>
            {f === "all" ? "الكل" : STATUS[f].label}
          </button>
        ))}
      </div>
      {courses.loading && !courses.data ? <Spinner /> : list.length === 0 ? (
        <EmptyState title="لا توجد دورات هنا بعد" hint={isAdmin ? "أنشئ أول دورة وابدأ المغامرة" : undefined} action={isAdmin && <Link href="/courses/edit" className="btn-primary">إنشاء دورة</Link>} />
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {list.map((c) => {
            const p = courseProgress(c, teamDays.data ?? []);
            return (
              <Link key={c.id} href={`/course?id=${c.id}`} className="card block p-4 transition hover:shadow-lg">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-bold text-navy">{c.name}</div>
                    <div className="text-xs text-muted">مجموعة {c.group_number || "—"}</div>
                  </div>
                  <Badge tone={STATUS[c.status].tone}>{STATUS[c.status].label}</Badge>
                </div>
                <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-sm text-ink/80">
                  <span className="flex items-center gap-1"><CalendarDays className="h-4 w-4 text-desert" />{fmtDate(c.start_date)} · {c.days} أيام</span>
                  <span className="flex items-center gap-1"><Users className="h-4 w-4 text-desert" />{c.teams_count} فرق</span>
                </div>
                <div className="mt-1 text-xs text-muted">المدرب: {name(c.trainer_id)} · الباص: {name(c.bus_supervisor_id)}</div>
                <div className="mt-3 h-2 rounded-full bg-sand-light">
                  <div className="h-2 rounded-full bg-forest" style={{ width: `${p.total ? (p.completed / p.total) * 100 : 0}%` }} />
                </div>
                <div className="mt-1 text-[11px] text-muted">التقييم: {p.completed}/{p.total} يوم-فريق {p.pending ? `· ${p.pending} متأخر` : ""}</div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
