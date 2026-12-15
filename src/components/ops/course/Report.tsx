"use client";
import { useEffect, useState } from "react";
import { sb } from "@/lib/supabase";
import { useAuth } from "@/lib/auth";
import { useLoad, useOps } from "@/lib/ops/data";
import type { CourseInstructorV, OpsCourse } from "@/lib/ops/types";
import { INSTRUCTOR_ITEMS } from "@/lib/assess";
import { Scale } from "@/components/Scale";
import { useToast } from "@/components/ui";
import { Spinner } from "@/components/brand";
import { Empty, Pick, fmtDT } from "../ui";

/**
 * Post-course report filled by the course leader: how each instructor did, how each activity went,
 * how logistics performed and when the buses actually left and arrived. Participants never rate logistics.
 */
type IR = { id?: string; instructor_id: string; reviewer_id?: string; clarity: number; safety: number; rapport: number; group_mgmt: number; motivation: number; strengths: string | null; improvements: string | null };
type AR = { activity_id: string; success: number; issue: string | null };
type LR = Record<string, boolean | string | null>;
type Bus = { id?: string; direction: "outbound" | "return"; planned_at: string; departed_at: string | null; arrived_at: string | null; supplier_id: string | null; notes: string | null };
type Sup = { id: string; name: string; category: string };

const LOG_CHECKS = [
  { key: "transport_on_time", label: "وصل النقل في موعده" },
  { key: "catering_on_time", label: "الوجبات في موعدها" },
  { key: "catering_sufficient", label: "الوجبات كافية وجيدة" },
  { key: "equipment_complete", label: "المعدات كاملة وسليمة" },
  { key: "accommodation_ready", label: "السكن / المخيم جاهز" },
] as const;

const local = (v: string | null) => (v ? new Date(new Date(v).getTime() - new Date(v).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : "");
const iso = (v: string) => (v ? new Date(v).toISOString() : null);

export function Report({ course }: { course: OpsCourse }) {
  const ops = useOps();
  const me = useAuth().profile?.id;
  const lead = useLoad<boolean>(() => sb().rpc("is_course_lead", { c: course.id }), [course.id]);
  const canRate = !!lead.data || ops.can("instructors.manage");
  const canLog = canRate || ops.can("logistics.manage");
  return (
    <div className="space-y-4">
      <div className="card bg-sand-light/40 p-3 text-xs text-muted">يعبّئه قائد الكورس بعد انتهائه. تقييمات المشاركين للمدربين والأنشطة تصل من استبيان ما بعد الكورس وتظهر في بطاقة المدرب ولوحة الإدارة.</div>
      <InstructorReviews course={course} me={me} canEdit={canRate} />
      <ActivityReviews course={course} canEdit={canRate} />
      <LogisticsReview course={course} canEdit={canLog} />
      <BusTrips course={course} canEdit={canLog || ops.can("courses.manage")} />
    </div>
  );
}

function Section({ title, hint, children }: { title: string; hint?: string; children: React.ReactNode }) {
  return <section className="card space-y-3 p-4"><div><h3 className="font-bold">{title}</h3>{hint && <p className="text-xs text-muted">{hint}</p>}</div>{children}</section>;
}

function InstructorReviews({ course, me, canEdit }: { course: OpsCourse; me?: string; canEdit: boolean }) {
  const toast = useToast();
  const list = useLoad<CourseInstructorV[]>(() => sb().from("course_instructors_v").select("*").eq("course_id", course.id).eq("assignment_status", "confirmed"), [course.id]);
  const revs = useLoad<IR[]>(() => sb().from("instructor_reviews").select("*").eq("course_id", course.id), [course.id]);
  const [open, setOpen] = useState<string | null>(null);
  if (!list.data || !revs.data) return <Section title="تقييم المدربين"><Spinner /></Section>;
  return (
    <Section title="تقييم المدربين" hint="خمسة بنود من 1 إلى 5، مع نقاط القوة وما يحتاج تحسين. لا يقيّم المدرب نفسه.">
      {!list.data.length ? <Empty title="لا يوجد مدربون مؤكدون" /> : list.data.map((i) => {
        const r = revs.data!.find((x) => x.instructor_id === i.instructor_id && x.reviewer_id === me) ?? revs.data!.find((x) => x.instructor_id === i.instructor_id);
        const avg = r ? (INSTRUCTOR_ITEMS.reduce((s, it) => s + Number(r[it.key]), 0) / INSTRUCTOR_ITEMS.length).toFixed(1) : null;
        return (
          <div key={i.id} className="rounded-xl border border-line p-3">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <b>{i.full_name}</b><span className="text-xs text-muted">{i.assigned_role === "lead" ? "رئيسي" : "مساعد"}</span>
              <span className={`ms-auto text-xs ${avg ? "font-bold" : "text-muted"}`}>{avg ? `المتوسط ${avg} / 5` : "لم يُقيَّم"}</span>
              {canEdit && <button className="btn-ghost btn-sm" onClick={() => setOpen(open === i.instructor_id ? null : i.instructor_id)}>{open === i.instructor_id ? "إغلاق" : r ? "تعديل" : "تقييم"}</button>}
            </div>
            {r && open !== i.instructor_id && (r.strengths || r.improvements) && (
              <div className="mt-2 grid gap-1 text-xs sm:grid-cols-2">
                {r.strengths && <div><span className="text-forest">نقاط القوة: </span>{r.strengths}</div>}
                {r.improvements && <div><span className="text-warn">للتحسين: </span>{r.improvements}</div>}
              </div>
            )}
            {open === i.instructor_id && <InstructorForm course={course} instructorId={i.instructor_id} value={r?.reviewer_id === me ? r : undefined}
              onSaved={() => { setOpen(null); void revs.reload(); toast("حُفظ تقييم المدرب ✓"); }} />}
          </div>
        );
      })}
    </Section>
  );
}

function InstructorForm({ course, instructorId, value, onSaved }: { course: OpsCourse; instructorId: string; value?: IR; onSaved: () => void }) {
  const toast = useToast();
  const [v, setV] = useState<IR>(value ?? { instructor_id: instructorId, clarity: 0, safety: 0, rapport: 0, group_mgmt: 0, motivation: 0, strengths: "", improvements: "" });
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (INSTRUCTOR_ITEMS.some((it) => !v[it.key])) return toast("قيّم البنود الخمسة", "err");
    setBusy(true);
    const row = { course_id: course.id, instructor_id: instructorId, clarity: v.clarity, safety: v.safety, rapport: v.rapport, group_mgmt: v.group_mgmt, motivation: v.motivation,
      strengths: v.strengths?.trim() || null, improvements: v.improvements?.trim() || null, updated_at: new Date().toISOString() };
    const { error } = value?.id ? await sb().from("instructor_reviews").update(row).eq("id", value.id) : await sb().from("instructor_reviews").insert(row);
    setBusy(false);
    if (error) return toast(error.message, "err");
    onSaved();
  };
  return (
    <div className="mt-3 space-y-2">
      {INSTRUCTOR_ITEMS.map((it) => <Scale key={it.key} label={it.label} value={v[it.key]} onChange={(n) => setV({ ...v, [it.key]: n })} />)}
      <div className="grid gap-2 sm:grid-cols-2">
        <textarea className="input min-h-16" placeholder="نقاط القوة" value={v.strengths ?? ""} onChange={(e) => setV({ ...v, strengths: e.target.value })} />
        <textarea className="input min-h-16" placeholder="ما يحتاج تحسين" value={v.improvements ?? ""} onChange={(e) => setV({ ...v, improvements: e.target.value })} />
      </div>
      <button className="btn-primary btn-sm" disabled={busy} onClick={save}>حفظ التقييم</button>
    </div>
  );
}

function ActivityReviews({ course, canEdit }: { course: OpsCourse; canEdit: boolean }) {
  const toast = useToast();
  const plan = useLoad<{ activity_id: string; activities: { name_ar: string } | null }[]>(() => sb().from("course_day_activities").select("activity_id, activities(name_ar)").eq("course_id", course.id) as never, [course.id]);
  const revs = useLoad<AR[]>(() => sb().from("activity_reviews").select("activity_id,success,issue").eq("course_id", course.id), [course.id]);
  const scores = useLoad<{ activity_id: string; benefit: number | null; enjoyment: number | null; responses: number }[]>(() => sb().rpc("course_activity_scores", { c: course.id }), [course.id]);
  if (!plan.data || !revs.data) return <Section title="تقييم الأنشطة"><Spinner /></Section>;
  const acts = [...new Map(plan.data.map((p) => [p.activity_id, p.activities?.name_ar ?? "—"])).entries()];
  const save = async (activity_id: string, patch: Partial<AR>) => {
    const cur = revs.data!.find((r) => r.activity_id === activity_id);
    const success = patch.success ?? cur?.success;
    if (!success) return toast("اختر درجة النجاح أولًا", "err");
    const { error } = await sb().from("activity_reviews").upsert({ course_id: course.id, activity_id, success, issue: (patch.issue !== undefined ? patch.issue : cur?.issue) || null, updated_at: new Date().toISOString() });
    if (error) return toast(error.message, "err");
    void revs.reload();
  };
  return (
    <Section title="تقييم الأنشطة" hint="نجاح النشاط من وجهة نظر القائد (1–5) وأي مشكلة حدثت. بجانبه متوسط تقييم المشاركين.">
      {!acts.length ? <Empty title="لا توجد أنشطة في خطة الكورس" /> : (
        <div className="space-y-2">
          {acts.map(([id, name]) => {
            const r = revs.data!.find((x) => x.activity_id === id);
            const s = scores.data?.find((x) => x.activity_id === id);
            return (
              <div key={id} className="rounded-xl border border-line p-3">
                <div className="mb-2 flex flex-wrap items-center gap-2 text-sm"><b>{name}</b>
                  <span className="ms-auto text-xs text-muted">{s && s.responses ? `المشاركون: فائدة ${s.benefit ?? "—"} · متعة ${s.enjoyment ?? "—"} (${s.responses})` : "لا ردود مشاركين بعد"}</span></div>
                {canEdit ? (<>
                  <Scale label="نجاح النشاط" value={r?.success ?? 0} onChange={(n) => void save(id, { success: n })} />
                  <input className="input mt-2" placeholder="مشكلة حدثت (اختياري) — تُحفظ عند الخروج من الحقل" defaultValue={r?.issue ?? ""} onBlur={(e) => { if ((e.target.value || null) !== (r?.issue ?? null)) void save(id, { issue: e.target.value }); }} />
                </>) : <div className="text-xs">{r ? `النجاح ${r.success}/5${r.issue ? ` — ${r.issue}` : ""}` : "لم يُقيَّم"}</div>}
              </div>
            );
          })}
        </div>
      )}
    </Section>
  );
}

function useSuppliers() {
  return useLoad<Sup[]>(() => sb().from("suppliers").select("id,name,category").order("name"), []);
}

function LogisticsReview({ course, canEdit }: { course: OpsCourse; canEdit: boolean }) {
  const toast = useToast();
  const sup = useSuppliers();
  const row = useLoad<LR | null>(() => sb().from("course_logistics_reviews").select("*").eq("course_id", course.id).maybeSingle(), [course.id]);
  const [v, setV] = useState<LR>({});
  useEffect(() => { if (row.data) setV(row.data); }, [row.data]);
  if (row.loading) return <Section title="تقييم اللوجستيات"><Spinner /></Section>;
  const opts = (cat: string) => (sup.data ?? []).filter((s) => s.category === cat || s.id === v[`${cat}_supplier_id`]).map((s) => ({ id: s.id, label: s.name }));
  const save = async () => {
    const { has_issue: _h, reviewed_by: _b, ...rest } = v;
    void _h; void _b;
    const { error } = await sb().from("course_logistics_reviews").upsert({ ...rest, course_id: course.id, reviewed_at: new Date().toISOString() });
    if (error) return toast(error.message, "err");
    toast("حُفظ تقييم اللوجستيات ✓"); void row.reload();
  };
  const yn = (k: string) => (
    <div className="flex gap-1">
      {[{ v: true, l: "نعم" }, { v: false, l: "لا" }].map((o) => (
        <button key={o.l} type="button" disabled={!canEdit} onClick={() => setV({ ...v, [k]: o.v })}
          className={`h-8 rounded-lg px-3 text-xs font-bold ${v[k] === o.v ? (o.v ? "bg-forest text-white" : "bg-danger text-white") : "bg-sand-light text-ink/70"}`}>{o.l}</button>
      ))}
    </div>
  );
  return (
    <Section title="تقييم اللوجستيات" hint="يقيّمه قائد الكورس — النقل والوجبات والمعدات والسكن، ومن المورد المسؤول.">
      <div className="space-y-2">
        {LOG_CHECKS.map((c) => <div key={c.key} className="flex items-center gap-2 text-sm"><span className="flex-1">{c.label}</span>{yn(c.key)}</div>)}
      </div>
      <div className="grid gap-2 sm:grid-cols-3">
        {[{ k: "transport", l: "مورد النقل" }, { k: "catering", l: "مورد الإعاشة" }, { k: "accommodation", l: "مورد السكن" }].map((s) => (
          <label key={s.k} className="text-xs text-muted">{s.l}
            <Pick value={(v[`${s.k}_supplier_id`] as string) ?? null} onChange={(x) => setV({ ...v, [`${s.k}_supplier_id`]: x })} options={opts(s.k)} />
          </label>
        ))}
      </div>
      <textarea className="input min-h-16" placeholder="ملاحظات" disabled={!canEdit} value={(v.notes as string) ?? ""} onChange={(e) => setV({ ...v, notes: e.target.value })} />
      {canEdit && <button className="btn-primary btn-sm" onClick={save}>حفظ</button>}
      {row.data?.has_issue === true && <div className="text-xs font-bold text-danger">سُجّلت مشكلة لوجستية في هذا الكورس — تظهر في لوحة اللوجستيات.</div>}
    </Section>
  );
}

function BusTrips({ course, canEdit }: { course: OpsCourse; canEdit: boolean }) {
  const toast = useToast();
  const sup = useSuppliers();
  const trips = useLoad<Bus[]>(() => sb().from("bus_trips").select("*").eq("course_id", course.id), [course.id]);
  if (!trips.data) return <Section title="رحلات الحافلات"><Spinner /></Section>;
  const save = async (b: Bus) => {
    const { error } = await sb().from("bus_trips").upsert({ ...b, course_id: course.id, updated_at: new Date().toISOString() }, { onConflict: "course_id,direction" });
    if (error) return toast(error.message, "err");
    toast("حُفظ ✓"); void trips.reload();
  };
  const stamp = (b: Bus, k: "departed_at" | "arrived_at") => void save({ ...b, [k]: new Date().toISOString() });
  return (
    <Section title="رحلات الحافلات" hint="الموعد المخطط ووقت الانطلاق والوصول الفعلي — يحسب منها مؤشر الالتزام بالمواعيد (تأخر أكثر من 15 دقيقة يُعد متأخرًا).">
      <div className="grid gap-3 md:grid-cols-2">
        {(["outbound", "return"] as const).map((d) => {
          const b = trips.data!.find((t) => t.direction === d);
          return <TripCard key={d + (b?.id ?? "")} dir={d} value={b} sup={sup.data ?? []} canEdit={canEdit} onSave={save} onStamp={stamp} />;
        })}
      </div>
    </Section>
  );
}

function TripCard({ dir, value, sup, canEdit, onSave, onStamp }: { dir: "outbound" | "return"; value?: Bus; sup: Sup[]; canEdit: boolean; onSave: (b: Bus) => void; onStamp: (b: Bus, k: "departed_at" | "arrived_at") => void }) {
  const [v, setV] = useState<Bus>(value ?? { direction: dir, planned_at: "", departed_at: null, arrived_at: null, supplier_id: null, notes: null });
  const late = v.planned_at && v.departed_at && new Date(v.departed_at).getTime() - new Date(v.planned_at).getTime() > 15 * 60000;
  return (
    <div className="rounded-xl border border-line p-3 text-sm">
      <div className="mb-2 flex items-center gap-2"><b>{dir === "outbound" ? "الذهاب" : "العودة"}</b>{late && <span className="text-xs font-bold text-danger">تأخر الانطلاق</span>}</div>
      <div className="grid gap-2">
        <label className="text-xs text-muted">الموعد المخطط<input type="datetime-local" className="input" disabled={!canEdit} value={local(v.planned_at)} onChange={(e) => setV({ ...v, planned_at: iso(e.target.value) ?? "" })} /></label>
        <label className="text-xs text-muted">انطلقت<input type="datetime-local" className="input" disabled={!canEdit} value={local(v.departed_at)} onChange={(e) => setV({ ...v, departed_at: iso(e.target.value) })} /></label>
        <label className="text-xs text-muted">وصلت<input type="datetime-local" className="input" disabled={!canEdit} value={local(v.arrived_at)} onChange={(e) => setV({ ...v, arrived_at: iso(e.target.value) })} /></label>
        <label className="text-xs text-muted">المورد<Pick value={v.supplier_id} onChange={(x) => setV({ ...v, supplier_id: x })} options={sup.filter((s) => s.category === "transport" || s.id === v.supplier_id).map((s) => ({ id: s.id, label: s.name }))} /></label>
      </div>
      {canEdit && (
        <div className="mt-2 flex flex-wrap gap-2">
          <button className="btn-primary btn-sm" disabled={!v.planned_at} onClick={() => onSave(v)}>حفظ</button>
          {value && !value.departed_at && <button className="btn-ghost btn-sm" onClick={() => onStamp(value, "departed_at")}>انطلقت الآن</button>}
          {value?.departed_at && !value.arrived_at && <button className="btn-ghost btn-sm" onClick={() => onStamp(value, "arrived_at")}>وصلت الآن</button>}
        </div>
      )}
      {value?.departed_at && <div className="mt-2 text-xs text-muted">انطلقت {fmtDT(value.departed_at)}{value.arrived_at ? ` · وصلت ${fmtDT(value.arrived_at)}` : ""}</div>}
    </div>
  );
}
