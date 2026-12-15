"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { MessagesSquare, ListChecks, AlertTriangle, Bus, ClipboardCheck, ClipboardList, PackageX, Plus, Tent, Boxes, ArrowLeft } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { useCached } from "@/lib/hooks";
import { sb } from "@/lib/supabase";
import type { Course, DailyEvaluation, EquipmentOrder, Item, Participant, TeamDay, FirstImpression } from "@/lib/types";
import { courseProgress } from "@/lib/progress";
import { Badge, DayDots, Stat } from "@/components/ui";
import { EmptyState, Spinner, CompassRose } from "@/components/brand";
import { CORE_VALUES, CRITERIA, LOW_RATING, STATUS_LABELS } from "@/lib/constants";
import { fmtDate } from "@/lib/format";
import { LeadCard } from "@/components/ops/home";

export default function Dashboard() {
  const { profile } = useAuth();
  const router = useRouter();
  // Anyone with operations access uses the operations home (/ops) as their home page.
  const hasOps = !!profile && (profile.role === "admin" || !!profile.ops_role_id);
  useEffect(() => { if (hasOps) router.replace("/ops"); }, [hasOps, router]);
  if (!profile) return null;
  if (hasOps) return <Spinner />;
  const first = profile.full_name.split(" ")[0];
  return (
    <div className="space-y-5">
      <div className="topo-dark relative overflow-hidden rounded-card p-5 text-white">
        <CompassRose accent={false} className="absolute -left-8 -top-8 h-36 w-36 text-white/10" />
        <p className="text-sand">أهلًا {first} 👋</p>
        <h1 className="mt-1 text-2xl font-bold">{greeting(profile.role)}</h1>
        <div className="mt-3 flex flex-wrap gap-1.5">
          {CORE_VALUES.map((v) => (
            <span key={v.label} className="rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] text-sand">{v.label}</span>
          ))}
        </div>
      </div>
      {profile.role === "admin" && <AdminHome />}
      {profile.role === "warehouse" && <WarehouseHome />}
      {profile.role === "trainer" && <LeadCard />}
      {profile.role === "trainer" && <TrainerHome userId={profile.id} />}
      {profile.role === "bus_supervisor" && <BusHome userId={profile.id} />}
      {(profile.role === "coordinator" || profile.role === "admin") && <JourneyHome userId={profile.id} />}
    </div>
  );
}

function greeting(role: string) {
  switch (role) {
    case "trainer": return "رحلة اليوم بانتظارك، لنقيّم فرقنا";
    case "warehouse": return "جاهزون لتجهيز المغامرة القادمة";
    case "bus_supervisor": return "الانطباع الأول يصنع البداية";
    case "coordinator": return "متابعة المشاركين قبل الرحلة وبعدها";
    default: return "نظرة عامة على المنصة";
  }
}

// ------------------------------------------------------------------ Admin
function AdminHome() {
  const courses = useCached<Course[]>("dash:courses", () => sb().from("courses").select("*").eq("status", "active").order("start_date"));
  const teamDays = useCached<TeamDay[]>("dash:team_days", () => sb().from("team_days").select("*"));
  const orders = useCached<EquipmentOrder[]>("dash:orders", () => sb().from("equipment_orders").select("*"));
  const losses = useCached<{ qty_lost: number; qty_damaged: number; equipment_orders: { returned_at: string | null } }[]>(
    "dash:losses",
    () => sb().from("order_lines").select("qty_lost,qty_damaged,equipment_orders!inner(returned_at)").or("qty_lost.gt.0,qty_damaged.gt.0") as never,
  );
  if (courses.loading && !courses.data) return <Spinner />;
  const cs = courses.data ?? [];
  const td = teamDays.data ?? [];
  const pending = cs.reduce((a, c) => a + courseProgress(c, td).pending, 0);
  const open = (orders.data ?? []).filter((o) => o.status !== "verified").length;

  // lost/damaged per month (last 6 months)
  const months: { key: string; label: string; lost: number; damaged: number }[] = [];
  for (let i = 5; i >= 0; i--) {
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() - i);
    months.push({ key: `${d.getFullYear()}-${d.getMonth()}`, label: d.toLocaleDateString("ar-SA-u-ca-gregory", { month: "short" }), lost: 0, damaged: 0 });
  }
  for (const l of losses.data ?? []) {
    const r = l.equipment_orders?.returned_at;
    if (!r) continue;
    const d = new Date(r);
    const m = months.find((x) => x.key === `${d.getFullYear()}-${d.getMonth()}`);
    if (m) { m.lost += l.qty_lost; m.damaged += l.qty_damaged; }
  }
  const thisMonth = months[months.length - 1];
  const maxBar = Math.max(1, ...months.map((m) => m.lost + m.damaged));

  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="دورات نشطة" value={cs.length} icon={<Tent className="h-6 w-6" />} href="/courses" />
        <Stat label="تقييمات معلّقة (فريق/يوم)" value={pending} icon={<ClipboardCheck className="h-6 w-6" />} tone="desert" href="/courses" />
        <Stat label="طلبات معدات مفتوحة" value={open} icon={<ClipboardList className="h-6 w-6" />} tone="forest" href="/orders" />
        <Stat label="مفقود/تالف هذا الشهر" value={thisMonth.lost + thisMonth.damaged} icon={<PackageX className="h-6 w-6" />} tone="danger" href="/reports" />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="card p-5">
          <h2 className="mb-4 font-bold text-navy">المفقود والتالف شهريًا</h2>
          <div className="flex h-40 items-end gap-3">
            {months.map((m) => (
              <div key={m.key} className="flex flex-1 flex-col items-center gap-1">
                <span className="text-xs font-bold">{m.lost + m.damaged || ""}</span>
                <div className="flex w-full flex-col-reverse overflow-hidden rounded-lg bg-sand-light" style={{ height: 110 }}>
                  <div className="bg-danger" style={{ height: `${(m.lost / maxBar) * 100}%` }} />
                  <div className="bg-desert" style={{ height: `${(m.damaged / maxBar) * 100}%` }} />
                </div>
                <span className="text-[11px] text-muted">{m.label}</span>
              </div>
            ))}
          </div>
          <div className="mt-3 flex gap-4 text-xs">
            <span className="flex items-center gap-1"><i className="h-3 w-3 rounded bg-danger" /> مفقود</span>
            <span className="flex items-center gap-1"><i className="h-3 w-3 rounded bg-desert" /> تالف</span>
          </div>
        </div>
        <div className="card p-5">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="font-bold text-navy">الدورات النشطة</h2>
            <Link href="/courses/edit" className="btn-primary btn-sm"><Plus className="h-4 w-4" /> دورة جديدة</Link>
          </div>
          {cs.length === 0 ? <p className="text-sm text-muted">لا توجد دورات نشطة.</p> : (
            <ul className="divide-y divide-sand">
              {cs.map((c) => {
                const p = courseProgress(c, td);
                return (
                  <li key={c.id}>
                    <Link href={`/course?id=${c.id}`} className="flex items-center justify-between gap-2 py-3">
                      <div>
                        <div className="font-semibold">{c.name}</div>
                        <div className="text-xs text-muted">{fmtDate(c.start_date)} · {c.days} أيام · {c.teams_count} فرق</div>
                      </div>
                      <Badge tone={p.pending ? "desert" : "forest"}>{p.completed}/{p.total} يوم-فريق</Badge>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </>
  );
}

// ------------------------------------------------------------------ Warehouse
function WarehouseHome() {
  const orders = useCached<(EquipmentOrder & { courses: Course })[]>("wh:orders", () => sb().from("equipment_orders").select("*, courses(*)").neq("status", "verified").order("created_at", { ascending: false }) as never);
  const courses = useCached<Course[]>("wh:courses", () => sb().from("courses").select("*").eq("status", "active").order("start_date"));
  const stock = useCached<Item[]>("stock", () => sb().from("stock_overview").select("*").eq("active", true).order("sort_order"));
  if (orders.loading && !orders.data) return <Spinner />;
  const os = orders.data ?? [];
  const withOrder = new Set(os.map((o) => o.course_id));
  const needOrder = (courses.data ?? []).filter((c) => !withOrder.has(c.id));
  const toVerify = os.filter((o) => o.status === "returned");
  const low = (stock.data ?? []).filter((i) => i.category !== "consumable" ? i.total_stock - (i.out_qty ?? 0) <= i.low_stock_threshold : i.total_stock <= i.low_stock_threshold);
  return (
    <>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="دورات تحتاج صرف" value={needOrder.length} icon={<Plus className="h-6 w-6" />} tone="desert" />
        <Stat label="بانتظار المطابقة" value={toVerify.length} icon={<ClipboardCheck className="h-6 w-6" />} tone="forest" />
        <Stat label="طلبات مفتوحة" value={os.length} icon={<ClipboardList className="h-6 w-6" />} href="/orders" />
        <Stat label="أصناف منخفضة" value={low.length} icon={<AlertTriangle className="h-6 w-6" />} tone="danger" href="/stock" />
      </div>
      {needOrder.length > 0 && (
        <Section title="دورات بانتظار صرف المعدات">
          {needOrder.map((c) => (
            <Link key={c.id} href={`/order?course=${c.id}`} className="card flex items-center justify-between p-4">
              <div>
                <div className="font-semibold">{c.name}</div>
                <div className="text-xs text-muted">تبدأ {fmtDate(c.start_date)}</div>
              </div>
              <span className="btn-accent btn-sm">صرف المعدات</span>
            </Link>
          ))}
        </Section>
      )}
      {toVerify.length > 0 && (
        <Section title="مرتجعات بانتظار المطابقة">
          {toVerify.map((o) => (
            <Link key={o.id} href={`/order?id=${o.id}`} className="card flex items-center justify-between p-4">
              <div className="font-semibold">{o.courses?.name}</div>
              <span className="btn-secondary btn-sm">مطابقة</span>
            </Link>
          ))}
        </Section>
      )}
      {low.length > 0 && (
        <Section title="تنبيه مخزون منخفض">
          <div className="card divide-y divide-sand">
            {low.map((i) => (
              <div key={i.id} className="flex justify-between p-3 text-sm">
                <span>{i.name_ar}</span>
                <Badge tone="danger">متاح {i.total_stock - (i.category === "consumable" ? 0 : i.out_qty ?? 0)}</Badge>
              </div>
            ))}
          </div>
        </Section>
      )}
      {needOrder.length + toVerify.length + low.length === 0 && <EmptyState title="كل شيء مرتّب ✨" hint="لا توجد مهام بانتظارك الآن" />}
    </>
  );
}

// ------------------------------------------------------------------ Trainer
function TrainerHome({ userId }: { userId: string }) {
  const courses = useCached<Course[]>("tr:courses:" + userId, () => sb().from("courses").select("*").eq("trainer_id", userId).neq("status", "archived").order("start_date"));
  const teamDays = useCached<TeamDay[]>("tr:team_days:" + userId, () => sb().from("team_days").select("*"), { table: "team_days", pk: ["course_id", "team", "day"] });
  const orders = useCached<EquipmentOrder[]>("tr:orders:" + userId, () => sb().from("equipment_orders").select("*"), { table: "equipment_orders", pk: ["id"] });
  const lows = useCached<(DailyEvaluation & { participants: Participant })[]>(
    "tr:lows:" + userId,
    () => sb().from("daily_evaluations").select("*, participants(*)").or(CRITERIA.map((c) => `${c.key}.lte.${LOW_RATING}`).join(",")) as never,
  );
  if (courses.loading && !courses.data) return <Spinner />;
  const cs = (courses.data ?? []).filter((c) => c.status === "active");
  const ids = new Set(cs.map((c) => c.id));
  const td = teamDays.data ?? [];
  const followUps = (lows.data ?? []).filter((l) => ids.has(l.course_id) && CRITERIA.some((c) => l[c.key] <= LOW_RATING));
  const os = (orders.data ?? []).filter((o) => ids.has(o.course_id));

  if (!cs.length) return <EmptyState title="لا توجد دورات مسندة إليك حاليًا" hint="سيظهر هنا كل ما يخص دوراتك القادمة" />;
  return (
    <>
      {followUps.length > 0 && (
        <div className="card border border-danger/40 bg-danger/[0.04] p-4">
          <div className="mb-2 flex items-center gap-2 font-bold text-danger"><AlertTriangle className="h-5 w-5" /> يحتاجون متابعتك</div>
          <ul className="space-y-1 text-sm">
            {followUps.slice(0, 8).map((l) => (
              <li key={l.participant_id + l.day}>
                <Link className="underline-offset-2 hover:underline" href={`/evaluate?course=${l.course_id}&team=${l.participants?.team}&day=${l.day}`}>
                  {l.participants?.full_name} — اليوم {l.day}: {CRITERIA.filter((c) => l[c.key] <= LOW_RATING).map((c) => c.label).join("، ")}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
      {cs.map((c) => {
        const p = courseProgress(c, td);
        const order = os.find((o) => o.course_id === c.id);
        return (
          <div key={c.id} className="card overflow-hidden">
            <Link href={`/course?id=${c.id}`} className="flex items-center justify-between bg-sand/50 p-4">
              <div>
                <div className="font-bold text-navy">{c.name}</div>
                <div className="text-xs text-muted">{fmtDate(c.start_date)} · {c.days} أيام {p.current ? `· اليوم ${p.current}` : ""}</div>
              </div>
              <ArrowLeft className="h-5 w-5 text-navy" />
            </Link>
            <div className="space-y-3 p-4">
              {p.teams.map((t) => (
                <div key={t.team} className="flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold">الفريق {t.team}</span>
                  <div className="flex items-center gap-2">
                    <DayDots days={c.days} done={t.done} current={p.current} />
                    <Link href={`/evaluate?course=${c.id}&team=${t.team}`} className="btn-primary btn-sm">قيّم</Link>
                  </div>
                </div>
              ))}
              {order && (order.status === "issued" || order.status === "received") && (
                <Link href={`/order?id=${order.id}`} className="flex items-center justify-between rounded-2xl bg-desert/10 p-3 text-sm font-semibold text-desert">
                  <span>المعدات: {STATUS_LABELS[order.status]}</span>
                  <span>{order.status === "issued" ? "تأكيد الاستلام ←" : "تسجيل الإرجاع ←"}</span>
                </Link>
              )}
            </div>
          </div>
        );
      })}
    </>
  );
}

// ------------------------------------------------------------------ Bus supervisor
function BusHome({ userId }: { userId: string }) {
  const courses = useCached<Course[]>("bus:courses:" + userId, () => sb().from("courses").select("*").eq("bus_supervisor_id", userId).eq("status", "active").order("start_date"));
  const parts = useCached<Participant[]>("bus:parts:" + userId, () => sb().from("participants").select("*"));
  const fi = useCached<FirstImpression[]>("bus:fi:" + userId, () => sb().from("first_impressions").select("*"), { table: "first_impressions", pk: ["participant_id"] });
  if (courses.loading && !courses.data) return <Spinner />;
  const cs = courses.data ?? [];
  if (!cs.length) return <EmptyState title="لا توجد رحلات مسندة إليك" hint="ستظهر هنا الدورات التي ترافقها" />;
  return (
    <>
      {cs.map((c) => {
        const ps = (parts.data ?? []).filter((p) => p.course_id === c.id);
        const done = (fi.data ?? []).filter((f) => f.course_id === c.id).length;
        return (
          <Link key={c.id} href={`/impressions?course=${c.id}`} className="card flex items-center gap-4 p-4">
            <div className="rounded-2xl bg-desert/15 p-3 text-desert"><Bus className="h-7 w-7" /></div>
            <div className="flex-1">
              <div className="font-bold text-navy">{c.name}</div>
              <div className="text-xs text-muted">{fmtDate(c.start_date)}</div>
              <div className="mt-2 h-2 rounded-full bg-sand-light">
                <div className="h-2 rounded-full bg-forest" style={{ width: `${ps.length ? (done / ps.length) * 100 : 0}%` }} />
              </div>
            </div>
            <Badge tone={done === ps.length && ps.length ? "forest" : "desert"}>{done}/{ps.length}</Badge>
          </Link>
        );
      })}
    </>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="mb-2 flex items-center gap-2 font-bold text-navy"><Boxes className="h-4 w-4" />{title}</h2>
      <div className="space-y-2">{children}</div>
    </section>
  );
}

// ------------------------------------------------------------------ Journey (coordinator + admin)
function JourneyHome({ userId }: { userId: string }) {
  const parts = useCached<Pick<Participant, "id" | "rsvp" | "needs_human" | "course_id">[]>("dash:journey", () =>
    sb().from("participants").select("id,rsvp,needs_human,course_id,courses!inner(start_date)").gte("courses.start_date", new Date(Date.now() - 86400000 * 7).toISOString().slice(0, 10)) as never);
  const tasks = useCached<{ id: string; assignee_id: string | null }[]>("dash:tasks", () => sb().from("staff_tasks").select("id,assignee_id").neq("status", "done"));
  const ps = parts.data ?? [];
  const mine = (tasks.data ?? []).filter((t) => t.assignee_id === userId).length;
  return (
    <div className="space-y-3">
      <h2 className="flex items-center gap-2 font-bold text-navy"><MessagesSquare className="h-5 w-5" /> رحلة المشاركين (الدورات القادمة)</h2>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Stat label="مؤكد" value={ps.filter((p) => p.rsvp === "confirmed").length} tone="forest" href="/journey" />
        <Stat label="معتذر" value={ps.filter((p) => p.rsvp === "declined").length} tone="danger" href="/journey" />
        <Stat label="لم يرد" value={ps.filter((p) => p.rsvp === "no_response" || p.rsvp === "pending").length} tone="desert" href="/journey" />
        <Stat label="يحتاج موظف" value={ps.filter((p) => p.needs_human).length} tone="danger" href="/journey" />
        <Stat label="مهامي المفتوحة" value={mine} icon={<ListChecks className="h-5 w-5" />} href="/tasks" />
      </div>
    </div>
  );
}
