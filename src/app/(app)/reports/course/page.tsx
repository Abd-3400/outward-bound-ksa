"use client";
import { Printer } from "lucide-react";
import { RoleGate } from "@/components/AppShell";
import { useCached, useQueryParam } from "@/lib/hooks";
import { sb } from "@/lib/supabase";
import type { Course, DailyEvaluation, EquipmentOrder, FirstImpression, Item, OrderLine, Participant, Profile, Report } from "@/lib/types";
import { CATEGORY_LABELS, CRITERIA, LOW_RATING, STATUS_LABELS } from "@/lib/constants";
import { avg, fmtDate } from "@/lib/format";
import { Badge, PageHeader, ScoreBar } from "@/components/ui";
import { Logo, Spinner, CompassRose } from "@/components/brand";
import { ExportButtons } from "@/components/ExportButtons";

export default function CourseReportPage() {
  return <RoleGate roles={["admin"]}><CourseReport /></RoleGate>;
}

function CourseReport() {
  const id = useQueryParam("id");
  const course = useCached<Course>(id ? "course:" + id : null, () => sb().from("courses").select("*").eq("id", id!).single());
  const parts = useCached<Participant[]>(id ? "parts:" + id : null, () => sb().from("participants").select("*").eq("course_id", id!).order("team").order("full_name"));
  const evals = useCached<DailyEvaluation[]>(id ? "evals:" + id : null, () => sb().from("daily_evaluations").select("*").eq("course_id", id!));
  const fi = useCached<FirstImpression[]>(id ? "fi:" + id : null, () => sb().from("first_impressions").select("*").eq("course_id", id!));
  const reps = useCached<Report[]>(id ? "reports:" + id : null, () => sb().from("reports").select("*").eq("course_id", id!));
  const order = useCached<EquipmentOrder[]>(id ? "order-of:" + id : null, () => sb().from("equipment_orders").select("*").eq("course_id", id!));
  const o = order.data?.[0];
  const lines = useCached<OrderLine[]>(o ? "lines:" + o.id : null, () => sb().from("order_lines").select("*").eq("order_id", o!.id));
  const items = useCached<Item[]>("items", () => sb().from("items").select("*").order("sort_order"));
  const people = useCached<Profile[]>("profiles", () => sb().from("profiles").select("*"));

  if (!id) return null;
  if (!course.data || !parts.data || !evals.data) return <Spinner />;
  const c = course.data;
  const ps = parts.data;
  const ev = evals.data;
  const pname = (uid: string | null) => people.data?.find((p) => p.id === uid)?.full_name ?? "—";
  const im = new Map((items.data ?? []).map((i) => [i.id, i]));
  const ls = (lines.data ?? []).filter((l) => im.has(l.item_id)).sort((a, b) => im.get(a.item_id)!.sort_order - im.get(b.item_id)!.sort_order);
  const teamIds = (t: number) => new Set(ps.filter((p) => p.team === t).map((p) => p.id));
  const crit = (rows: DailyEvaluation[], k: (typeof CRITERIA)[number]["key"]) => avg(rows.map((r) => r[k]));
  const rs = reps.data ?? [];
  const totals = ls.reduce(
    (a, l) => {
      const cons = im.get(l.item_id)!.category === "consumable";
      a.issued += l.qty_issued; a.lost += l.qty_lost; a.damaged += l.qty_damaged;
      if (cons) a.used += l.qty_received ?? l.qty_issued; else a.returned += l.qty_verified ?? l.qty_returned ?? 0;
      return a;
    },
    { issued: 0, returned: 0, lost: 0, damaged: 0, used: 0 },
  );

  return (
    <div className="space-y-5">
      <PageHeader title="تقرير الدورة" subtitle={c.name} back={`/course?id=${c.id}`}
        actions={<button className="btn-ghost btn-sm" onClick={() => window.print()}><Printer className="h-4 w-4" /> طباعة</button>} />
      <div className="card flex flex-wrap items-center justify-between gap-3 p-4 print:hidden">
        <span className="text-sm font-semibold">تقرير المعدات</span><ExportButtons type="equipment" filters={{ course: c.id }} />
        <span className="text-sm font-semibold">ملخص التقييم</span><ExportButtons type="evaluation" filters={{ course: c.id }} />
      </div>

      <div className="hidden items-center justify-between border-b-2 border-navy pb-3 print:flex">
        <Logo className="h-12" />
        <div className="text-end">
          <div className="text-lg font-bold">{c.name}</div>
          <div className="text-xs">مجموعة {c.group_number} · {fmtDate(c.start_date)} · {c.days} أيام · المدرب: {pname(c.trainer_id)}</div>
        </div>
      </div>

      {/* ---------------- Equipment ---------------- */}
      <section className="card p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-bold text-navy">تقرير المعدات</h2>
          {o && <Badge tone={o.status === "verified" ? "forest" : "desert"}>{STATUS_LABELS[o.status]}</Badge>}
        </div>
        {!o ? <p className="text-sm text-muted">لم تُصرف معدات لهذه الدورة بعد.</p> : (
          <>
            <div className="mb-4 grid grid-cols-5 gap-2 text-center text-xs">
              {[["مصروف", totals.issued], ["مُرجع", totals.returned], ["مفقود", totals.lost], ["تالف", totals.damaged], ["مستهلكات", totals.used]].map(([l, v]) => (
                <div key={l as string} className="rounded-xl bg-sand-light p-2"><div className="text-lg font-bold">{v}</div>{l}</div>
              ))}
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[520px] text-sm">
                <thead className="bg-sand/60 text-xs"><tr><th className="p-2 text-start">الصنف</th><th className="p-2">مصروف</th><th className="p-2">مستلم</th><th className="p-2">مُرجع</th><th className="p-2">مفقود</th><th className="p-2">تالف</th></tr></thead>
                <tbody className="divide-y divide-sand">
                  {ls.map((l) => {
                    const it = im.get(l.item_id)!;
                    const cons = it.category === "consumable";
                    return (
                      <tr key={l.id} className={l.qty_lost + l.qty_damaged > 0 ? "bg-danger/5" : ""}>
                        <td className="p-2">{it.name_ar} <span className="text-[10px] text-muted">({CATEGORY_LABELS[it.category]})</span>{l.return_note && <div className="text-[11px] text-muted">{l.return_note}</div>}</td>
                        <td className="p-2 text-center">{l.qty_issued}</td>
                        <td className="p-2 text-center">{l.qty_received ?? "—"}</td>
                        <td className="p-2 text-center">{cons ? "مستهلك" : l.qty_verified ?? l.qty_returned ?? "—"}</td>
                        <td className="p-2 text-center">{l.qty_lost || ""}</td>
                        <td className="p-2 text-center">{l.qty_damaged || ""}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-xs text-muted">
              الصرف: {pname(o.issued_by)} ({fmtDate(o.issued_at)}) · الاستلام: {pname(o.received_by)} ({fmtDate(o.received_at)}) · الإرجاع: {pname(o.returned_by)} ({fmtDate(o.returned_at)}) · المطابقة: {pname(o.verified_by)} ({fmtDate(o.verified_at)})
            </p>
          </>
        )}
      </section>

      {/* ---------------- Evaluation ---------------- */}
      <section className="card relative overflow-hidden p-5">
        <CompassRose accent={false} className="pointer-events-none absolute -left-10 -top-10 h-40 w-40 text-navy/5" />
        <h2 className="mb-3 text-lg font-bold text-navy">ملخص التقييم</h2>
        <div className="mb-4 grid grid-cols-2 gap-2 text-center text-xs sm:grid-cols-4">
          <div className="rounded-xl bg-sand-light p-2"><div className="text-lg font-bold">{avg((fi.data ?? []).map((f) => f.rating)).toFixed(1)}</div>متوسط الانطباع الأول</div>
          <div className="rounded-xl bg-sand-light p-2"><div className="text-lg font-bold">{rs.filter((r) => r.status === "approved").length}/{ps.length}</div>تقارير معتمدة</div>
          <div className="rounded-xl bg-sand-light p-2"><div className="text-lg font-bold">{rs.filter((r) => r.sent_at).length}</div>تقارير أُرسلت</div>
          <div className="rounded-xl bg-sand-light p-2"><div className="text-lg font-bold">{ps.length - rs.filter((r) => r.sent_at).length}</div>بانتظار الإرسال</div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {CRITERIA.map((k) => <ScoreBar key={k.key} label={k.label} value={crit(ev, k.key)} />)}
        </div>

        <h3 className="mb-2 mt-6 font-bold text-navy">حسب الفريق</h3>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-sm">
            <thead className="bg-sand/60 text-xs"><tr><th className="p-2 text-start">الفريق</th>{CRITERIA.map((k) => <th key={k.key} className="p-2">{k.label}</th>)}</tr></thead>
            <tbody className="divide-y divide-sand">
              {Array.from({ length: c.teams_count }, (_, i) => i + 1).map((t) => {
                const ids = teamIds(t);
                const rows = ev.filter((e) => ids.has(e.participant_id));
                return <tr key={t}><td className="p-2 font-semibold">الفريق {t}</td>{CRITERIA.map((k) => <td key={k.key} className="p-2 text-center">{rows.length ? crit(rows, k.key).toFixed(1) : "—"}</td>)}</tr>;
              })}
            </tbody>
          </table>
        </div>

        <h3 className="mb-2 mt-6 font-bold text-navy">المشاركون</h3>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-sm">
            <thead className="bg-sand/60 text-xs"><tr><th className="p-2 text-start">الاسم</th><th className="p-2">الفريق</th><th className="p-2">الانطباع</th><th className="p-2">المتوسط</th><th className="p-2">متابعة</th><th className="p-2">التقرير</th></tr></thead>
            <tbody className="divide-y divide-sand">
              {ps.map((p) => {
                const rows = ev.filter((e) => e.participant_id === p.id);
                const a = avg(rows.flatMap((r) => CRITERIA.map((k) => r[k.key])));
                const lows = rows.filter((r) => CRITERIA.some((k) => r[k.key] <= LOW_RATING)).length;
                const rep = rs.find((r) => r.participant_id === p.id);
                return (
                  <tr key={p.id}>
                    <td className="p-2">{p.full_name}</td>
                    <td className="p-2 text-center">{p.team}</td>
                    <td className="p-2 text-center">{fi.data?.find((f) => f.participant_id === p.id)?.rating ?? "—"}</td>
                    <td className="p-2 text-center font-semibold">{rows.length ? a.toFixed(1) : "—"}</td>
                    <td className="p-2 text-center">{lows ? <Badge tone="danger">{lows} يوم</Badge> : ""}</td>
                    <td className="p-2 text-center">{rep?.sent_at ? <Badge tone="forest">أُرسل</Badge> : rep?.status === "approved" ? <Badge tone="navy">معتمد</Badge> : rep ? <Badge tone="warn">مسودة</Badge> : <Badge tone="muted">—</Badge>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
