"use client";
/**
 * Home per directorate: what I must do now (my alerts and tasks), how my directorate is doing (headline + 3),
 * and this week's courses seen from my directorate. Plus the course lead's checklist for whoever leads a course.
 */
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle2, Circle, Gauge, ListChecks, Megaphone, Truck, Tent, Users, Briefcase, Flag } from "lucide-react";
import { sb } from "@/lib/supabase";
import { useAuth } from "@/lib/auth";
import { useLoad, useOps } from "@/lib/ops/data";
import { COURSE_STATUS, PRIORITY, todayRiyadh } from "@/lib/ops/labels";
import type { CourseLifecycle, TaskV } from "@/lib/ops/types";
import { Spinner } from "@/components/brand";
import { Pill, fmtD, fmtDT } from "./ui";
import { MainKpi, SmallKpi, type KpiV } from "./kpi";
import { AlertList, type AlertV } from "./alerts";
import { ReportIncident } from "./safety";

export const DIR_NAMES: Record<string, string> = {
  OPS: "مكتب مدير التشغيل", PRG: "البرامج والمشاريع", INS: "المدربون", PTC: "المشاركون", SAS: "المواقع والسلامة", LGS: "الدعم اللوجستي",
};
/** The one thing each directorate does most, one tap away. */
const QUICK: Record<string, { label: string; href: string; icon: typeof Flag }> = {
  OPS: { label: "قرار GO/NO-GO", href: "/ops/courses?status=no_decision", icon: Flag },
  PRG: { label: "إنشاء كورس من طلب", href: "/ops/projects?status=open", icon: Briefcase },
  INS: { label: "نداء للمتعاونين", href: "/ops/calls?new=1", icon: Megaphone },
  PTC: { label: "تذكير الناقصين", href: "/journey", icon: Users },
  LGS: { label: "تجهيز الكورسات القادمة", href: "/ops/logistics", icon: Truck },
};
/** Which tab of the course page each directorate opens. */
const COURSE_TAB: Record<string, string> = { PRG: "overview", INS: "instructors", PTC: "participants", SAS: "weather", LGS: "logistics", OPS: "readiness" };

const addDays = (d: string, n: number) => { const x = new Date(d + "T00:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

type Lead = { id: string; name: string; start: string; days: number; phase: "before" | "during" | "after"; items: { label: string; done: boolean; href: string }[] };
const PHASE = { before: "قبل الكورس", during: "أثناء الكورس", after: "بعد الكورس" };

/** For whoever leads a course (trainer, coordinator or confirmed lead instructor): what is still required. */
export function LeadCard() {
  const l = useLoad<Lead[]>(() => sb().rpc("my_lead_courses") as never, []);
  if (!l.data?.length) return null;
  return (
    <section className="card space-y-3 border-2 border-navy/30 p-4" data-tour="lead">
      <h2 className="flex items-center gap-2 text-sm font-bold text-navy"><Tent className="h-4 w-4" /> أنت قائد كورس — المطلوب منك</h2>
      {l.data.map((c) => {
        const left = c.items.filter((i) => !i.done).length;
        return (
          <div key={c.id} className="rounded-xl border border-sand p-3">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <Link href={`/ops/course?id=${c.id}`} className="font-bold hover:underline">{c.name}</Link>
              <span className="text-xs text-muted">{fmtD(c.start)} · {c.days} أيام</span>
              <span className="rounded-full bg-navy/10 px-2 text-xs font-semibold text-navy">{PHASE[c.phase]}</span>
              <span className={`ms-auto text-xs font-bold ${left ? "text-warn" : "text-forest"}`}>{left ? `باقي ${left}` : "مكتمل ✓"}</span>
            </div>
            <ul className="mt-2 grid gap-1 sm:grid-cols-2">
              {c.items.map((i) => (
                <li key={i.label}><Link href={i.href} className={`flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm hover:bg-sand-light ${i.done ? "text-muted" : "font-semibold"}`}>
                  {i.done ? <CheckCircle2 className="h-4 w-4 text-forest" /> : <Circle className="h-4 w-4 text-warn" />}{i.label}</Link></li>
              ))}
            </ul>
          </div>
        );
      })}
    </section>
  );
}

function MyTasks() {
  const me = useAuth().profile?.id ?? "";
  const t = useLoad<TaskV[]>(() => sb().from("tasks_v").select("*").eq("assignee_user_id", me).not("status", "in", "(completed,cancelled)").order("due_date", { nullsFirst: false }).limit(8), [me]);
  if (!t.data) return <div className="card p-4"><Spinner /></div>;
  const today = todayRiyadh();
  return (
    <section className="card p-0">
      <h2 className="flex items-center gap-2 border-b border-sand px-4 py-2.5 text-sm font-bold"><ListChecks className="h-4 w-4" /> مهامي
        <Link href="/ops/tasks?f=mine" className="ms-auto text-xs font-semibold text-navy underline">كل مهامي</Link></h2>
      {!t.data.length ? <p className="px-4 py-3 text-sm text-muted">لا توجد مهام مفتوحة باسمك.</p> : (
        <ul className="divide-y divide-sand">
          {t.data.map((x) => (
            <li key={x.id}><Link href={`/ops/task?id=${x.id}`} className="flex items-center gap-2 px-4 py-2 text-sm hover:bg-sand-light">
              <span className="min-w-0 flex-1 truncate font-semibold">{x.title}</span>
              {x.course_name && <span className="hidden truncate text-xs text-muted sm:inline">{x.course_name}</span>}
              <span className={`text-xs tabular-nums ${x.is_overdue ? "font-bold text-danger" : x.due_date === today ? "font-bold text-warn" : "text-muted"}`}>{x.is_overdue ? "متأخرة" : x.due_date === today ? "اليوم" : fmtD(x.due_date)}</span>
              <span className="text-[11px] text-muted">{PRIORITY[x.priority]?.label}</span>
            </Link></li>
          ))}
        </ul>
      )}
    </section>
  );
}

type WeekCourse = { id: string; name: string; course_code: string; start_date: string; days: number; lifecycle_status: CourseLifecycle; readiness_percentage: number };
function WeekCourses({ code }: { code: string }) {
  const today = todayRiyadh();
  const c = useLoad<WeekCourse[]>(() => sb().from("courses").select("id,name,course_code,start_date,days,lifecycle_status,readiness_percentage").is("deleted_at", null)
    .not("lifecycle_status", "in", "(cancelled,closed,draft)").lte("start_date", addDays(today, 7)).gte("start_date", addDays(today, -14)).order("start_date").limit(30), [today]);
  const risks = useLoad<{ course_id: string; level: string }[]>(() => sb().from("course_weather_risks").select("course_id,level").gte("day", today), [today]);
  if (!c.data) return null;
  const rows = c.data.filter((x) => addDays(x.start_date, x.days - 1) >= today);
  return (
    <section className="card p-0">
      <h2 className="flex items-center gap-2 border-b border-sand px-4 py-2.5 text-sm font-bold"><Tent className="h-4 w-4" /> كورسات هذا الأسبوع</h2>
      {!rows.length ? <p className="px-4 py-3 text-sm text-muted">لا كورسات جارية أو تبدأ خلال 7 أيام.</p> : (
        <ul className="divide-y divide-sand">
          {rows.map((x) => {
            const wx = (risks.data ?? []).filter((r) => r.course_id === x.id);
            return (
              <li key={x.id}><Link href={`/ops/course?id=${x.id}&tab=${COURSE_TAB[code] ?? "overview"}`} className="flex flex-wrap items-center gap-2 px-4 py-2 text-sm hover:bg-sand-light">
                <span className="font-semibold">{x.name}</span><span className="text-xs text-muted">{fmtD(x.start_date)} · {x.days} أيام</span>
                {wx.length > 0 && <span className={`rounded-full px-2 text-[11px] font-bold ${wx.some((r) => r.level === "red") ? "bg-danger/10 text-danger" : "bg-warn/10 text-warn"}`}>طقس: {wx.length} تنبيه</span>}
                <span className="ms-auto text-xs text-muted">الجاهزية {Math.round(x.readiness_percentage)}%</span>
                <Pill map={COURSE_STATUS} value={x.lifecycle_status} />
              </Link></li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

type Trip = { id: string; direction: string; planned_at: string; departed_at: string | null; arrived_at: string | null; courses: { id: string; name: string } | null };
function TodayTrips() {
  const today = todayRiyadh();
  const t = useLoad<Trip[]>(() => sb().from("bus_trips").select("id,direction,planned_at,departed_at,arrived_at,courses(id,name)")
    .gte("planned_at", `${today}T00:00:00+03:00`).lt("planned_at", `${addDays(today, 1)}T00:00:00+03:00`).order("planned_at") as never, [today]);
  if (!t.data) return null;
  return (
    <section className="card p-0">
      <h2 className="flex items-center gap-2 border-b border-sand px-4 py-2.5 text-sm font-bold"><Truck className="h-4 w-4" /> رحلات اليوم</h2>
      {!t.data.length ? <p className="px-4 py-3 text-sm text-muted">لا رحلات مجدولة اليوم.</p> : (
        <ul className="divide-y divide-sand">
          {t.data.map((x) => {
            const late = !x.departed_at && new Date(x.planned_at).getTime() + 15 * 60000 < Date.now();
            return (
              <li key={x.id}><Link href={`/ops/course?id=${x.courses?.id}&tab=report`} className="flex flex-wrap items-center gap-2 px-4 py-2 text-sm hover:bg-sand-light">
                <span className="font-semibold">{x.courses?.name}</span><span className="text-xs text-muted">{x.direction === "outbound" ? "ذهاب" : "عودة"} · {fmtDT(x.planned_at)}</span>
                <span className={`ms-auto text-xs font-bold ${x.arrived_at ? "text-forest" : x.departed_at ? "text-navy" : late ? "text-danger" : "text-muted"}`}>
                  {x.arrived_at ? "وصلت" : x.departed_at ? "في الطريق" : late ? "لم تنطلق — متأخرة" : "لم تنطلق"}</span>
              </Link></li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

type Call = { id: string; needed: number; role: string; courses: { name: string; start_date: string } | null; call_invites: { status: string }[] };
function OpenCalls() {
  const c = useLoad<Call[]>(() => sb().from("instructor_calls").select("id,needed,role,courses(name,start_date),call_invites(status)").eq("status", "open").order("created_at") as never, []);
  if (!c.data?.length) return null;
  return (
    <section className="card p-0">
      <h2 className="flex items-center gap-2 border-b border-sand px-4 py-2.5 text-sm font-bold"><Megaphone className="h-4 w-4" /> نداءات مفتوحة</h2>
      <ul className="divide-y divide-sand">
        {c.data.map((x) => {
          const st = (s: string) => x.call_invites.filter((v) => v.status === s).length;
          return (
            <li key={x.id}><Link href={`/ops/calls?id=${x.id}`} className="flex flex-wrap items-center gap-2 px-4 py-2 text-sm hover:bg-sand-light">
              <span className="font-semibold">{x.courses?.name}</span><span className="text-xs text-muted">{fmtD(x.courses?.start_date)}</span>
              <span className="ms-auto text-xs">مطلوب {x.needed} · متاح <b className="text-forest">{st("available")}</b> · اختير <b>{st("selected")}</b> · بانتظار رد {st("pending")}</span>
            </Link></li>
          );
        })}
      </ul>
    </section>
  );
}

interface Dash { main: KpiV; support: KpiV[]; alerts: AlertV[] }

export function DirectorateHome({ code }: { code: string }) {
  const ops = useOps();
  const router = useRouter();
  const today = todayRiyadh();
  const d = useLoad<Dash>(() => sb().rpc("directorate_dashboard", { p_code: code, p_from: addDays(today, -90), p_to: addDays(today, 30) }) as never, [code, today]);
  const q = QUICK[code];
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-bold text-navy">الرئيسية — {DIR_NAMES[code]}</h1>
          <p className="text-xs text-muted">اليوم {fmtD(today)} · ما يلزمك الآن، ثم وضع إدارتك، ثم كورسات الأسبوع</p>
        </div>
        {code === "SAS" ? <ReportIncident onDone={(id) => router.push(`/ops/incident?id=${id}`)} label="بلاغ حادث" />
          : q && <Link href={q.href} className="btn-primary btn-sm"><q.icon className="h-4 w-4" /> {q.label}</Link>}
      </div>
      <LeadCard />
      <div data-tour="kpis" className="space-y-4">
        {d.data ? <AlertList live={d.data.alerts} dir={code} /> : <AlertList mine title="تنبيهاتي" empty="لا توجد تنبيهات باسمك" />}
      </div>
      <MyTasks />
      {code === "INS" && <OpenCalls />}
      {code === "LGS" && <TodayTrips />}
      {d.data && (
        <>
          <MainKpi k={d.data.main} />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">{d.data.support.map((k) => <SmallKpi key={k.label} k={k} />)}</div>
          <Link href={`/ops/dashboards?d=${code}`} className="inline-flex items-center gap-1 text-sm font-semibold text-navy underline"><Gauge className="h-4 w-4" /> لوحة الإدارة كاملة</Link>
        </>
      )}
      <WeekCourses code={code} />
      {!ops.ready && <Spinner />}
    </div>
  );
}
