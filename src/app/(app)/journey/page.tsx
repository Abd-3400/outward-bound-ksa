"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, Bell, Bus, CheckCircle2, Clock, FlaskConical, MessageCircle, MoreVertical, Phone, PhoneOff, Play, Search, Settings2, UserCheck, UserX, XCircle } from "lucide-react";
import { RoleGate } from "@/components/AppShell";
import { Badge, Field, Modal, PageHeader, useToast } from "@/components/ui";
import { EmptyState, Spinner } from "@/components/brand";
import { ExportButtons } from "@/components/ExportButtons";
import { useAuth } from "@/lib/auth";
import { useCached, useQueryParam } from "@/lib/hooks";
import { sb } from "@/lib/supabase";
import { journeyAction } from "@/lib/journey/client";
import { BUCKET_LABELS, RSVP_LABELS, fmtRiyadh, fmtTime, type Bucket } from "@/lib/journey/shared";
import { fmtDate } from "@/lib/format";
import type { BusAttendance, Course, JourneyMessage, JourneySettings, Participant, Profile, StaffTask } from "@/lib/types";

export default function JourneyPage() {
  return (
    <RoleGate roles={["admin", "coordinator"]}>
      <Journey />
    </RoleGate>
  );
}

function bucketsOf(p: Participant, att?: BusAttendance, openTask?: boolean): Bucket[] {
  const b: Bucket[] = [];
  if (p.rsvp === "confirmed") b.push("confirmed");
  if (p.rsvp === "declined") b.push("declined");
  if (p.rsvp === "no_response") b.push("no_response");
  if (p.rsvp === "pending") b.push("pending");
  if (p.needs_human || openTask) b.push("human");
  if (att?.status === "present") b.push("attended");
  if (att?.status === "absent") b.push("no_show");
  return b;
}

const BUCKET_STYLE: Record<Bucket, { icon: React.ReactNode; tone: string }> = {
  confirmed: { icon: <CheckCircle2 className="h-5 w-5" />, tone: "text-forest bg-forest/10" },
  declined: { icon: <XCircle className="h-5 w-5" />, tone: "text-danger bg-danger/10" },
  no_response: { icon: <PhoneOff className="h-5 w-5" />, tone: "text-desert bg-desert-light/20" },
  pending: { icon: <Clock className="h-5 w-5" />, tone: "text-muted bg-sand-light" },
  human: { icon: <AlertTriangle className="h-5 w-5" />, tone: "text-danger bg-danger/10" },
  attended: { icon: <UserCheck className="h-5 w-5" />, tone: "text-forest bg-forest/10" },
  no_show: { icon: <UserX className="h-5 w-5" />, tone: "text-danger bg-danger/10" },
};

function Journey() {
  const router = useRouter();
  const toast = useToast();
  const { profile } = useAuth();
  const param = useQueryParam("course");
  const courses = useCached<Course[]>("journey:courses", () => sb().from("courses").select("*").neq("status", "archived").order("start_date", { ascending: false }));
  const settings = useCached<JourneySettings>("journey:settings", () => sb().from("journey_settings").select("*").eq("id", 1).single());
  const courseId = param ?? pickDefault(courses.data ?? []);
  const parts = useCached<Participant[]>(courseId ? "journey:parts:" + courseId : null, () => sb().from("participants").select("*").eq("course_id", courseId!).order("team").order("full_name"));
  const att = useCached<BusAttendance[]>(courseId ? "journey:att:" + courseId : null, () => sb().from("bus_attendance").select("*").eq("course_id", courseId!));
  const tasks = useCached<StaffTask[]>(courseId ? "journey:tasks:" + courseId : null, () => sb().from("staff_tasks").select("*").eq("course_id", courseId!).neq("status", "done"));
  const last = useCached<Pick<JourneyMessage, "participant_id" | "created_at" | "direction">[]>(courseId ? "journey:last:" + courseId : null, () =>
    sb().from("journey_messages").select("participant_id,created_at,direction").eq("course_id", courseId!).in("channel", ["whatsapp", "call"]).order("created_at", { ascending: false }).limit(1000),
  );
  const [filter, setFilter] = useState<Bucket | "all">("all");
  const [q, setQ] = useState("");
  const [team, setTeam] = useState(0);
  const [menu, setMenu] = useState<Participant | null>(null);
  const [note, setNote] = useState<{ p: Participant; text: string; kind: "note" | "mark_contacted" } | null>(null);
  const [logi, setLogi] = useState(false);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    if (!param && courseId) router.replace(`/journey?course=${courseId}`);
  }, [param, courseId, router]);

  const course = (courses.data ?? []).find((c) => c.id === courseId) ?? null;
  const attOf = useMemo(() => new Map((att.data ?? []).map((a) => [a.participant_id, a])), [att.data]);
  const taskOf = useMemo(() => new Set((tasks.data ?? []).map((t) => t.participant_id)), [tasks.data]);
  const lastOf = useMemo(() => {
    const m = new Map<string, { created_at: string; direction: string }>();
    for (const x of last.data ?? []) if (x.participant_id && !m.has(x.participant_id)) m.set(x.participant_id, x);
    return m;
  }, [last.data]);

  if (courses.loading && !courses.data) return <Spinner />;
  if (!courses.data?.length) return <EmptyState title="لا توجد دورات" />;

  const ps = parts.data ?? [];
  const counts = Object.fromEntries((Object.keys(BUCKET_LABELS) as Bucket[]).map((b) => [b, ps.filter((p) => bucketsOf(p, attOf.get(p.id), taskOf.has(p.id)).includes(b)).length])) as Record<Bucket, number>;
  const shown = ps.filter((p) => (filter === "all" || bucketsOf(p, attOf.get(p.id), taskOf.has(p.id)).includes(filter)) && (!team || p.team === team) && (!q || p.full_name.includes(q) || (p.phone ?? "").includes(q)));
  const reloadAll = () => Promise.all([parts.reload(), att.reload(), tasks.reload(), last.reload()]);

  const act = async (body: Record<string, unknown>) => {
    try {
      const r = await journeyAction(body);
      toast(r.message ?? "تم ✓");
      await reloadAll();
    } catch (e) {
      toast((e as Error).message, "err");
    }
  };
  const runNow = async () => {
    setRunning(true);
    try {
      const r = await journeyAction({ action: "tick" });
      const n = Object.values(r.stats ?? {}).reduce((a, b) => a + b, 0);
      toast(n ? `تم التشغيل: ${Object.entries(r.stats ?? {}).map(([k, v]) => `${k} ${v}`).join("، ")}` : "تم التشغيل — لا يوجد شيء مستحق الآن");
      await reloadAll();
    } catch (e) {
      toast((e as Error).message, "err");
    } finally {
      setRunning(false);
    }
  };

  const s = settings.data;
  return (
    <div className="space-y-4 pb-10">
      <PageHeader title="متابعة المشاركين" subtitle="رحلة كل مشارك من التسجيل حتى ما بعد المعسكر" actions={<Link href="/tasks" className="btn-ghost btn-sm">المهام</Link>} />

      {s?.simulation_mode && (
        <div className="card flex flex-wrap items-center gap-3 border-2 border-desert-light bg-desert-light/10 p-3 text-sm">
          <FlaskConical className="h-5 w-5 text-desert" />
          <div className="flex-1">
            <b>وضع المحاكاة مفعّل</b> — لا تُرسل رسائل أو اتصالات حقيقية، كل شيء يُسجّل هنا فقط.
            {s.sim_clock_offset_minutes ? <span className="ms-1 text-desert">الساعة المحاكاة: {fmtRiyadh(new Date(Date.now() + s.sim_clock_offset_minutes * 60000))}</span> : null}
          </div>
          <Link href={`/journey/simulator?course=${courseId}`} className="btn-accent btn-sm">جهاز المشارك (المحاكي)</Link>
        </div>
      )}

      <div className="card flex flex-wrap items-center gap-3 p-4">
        <select className="input max-w-md flex-1" value={courseId ?? ""} onChange={(e) => router.replace(`/journey?course=${e.target.value}`)}>
          {(courses.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.name} — {fmtDate(c.start_date)}</option>)}
        </select>
        {course && (
          <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
            <Bus className="h-4 w-4" /> {fmtTime(course.bus_time)} · {course.meeting_point || "نقطة التجمع غير محددة"}
            <button className="btn-ghost btn-sm" onClick={() => setLogi(true)}><Settings2 className="h-4 w-4" /> تفاصيل الرحلة</button>
          </div>
        )}
        <div className="ms-auto flex flex-wrap gap-2">
          <button className="btn-primary btn-sm" disabled={running} onClick={runNow}><Play className="h-4 w-4" /> {running ? "جارٍ…" : "تشغيل الآن"}</button>
          {courseId && <ExportButtons type="journey" filters={{ course: courseId }} compact />}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
        {(Object.keys(BUCKET_LABELS) as Bucket[]).map((b) => (
          <button key={b} onClick={() => setFilter(filter === b ? "all" : b)} className={`card flex items-center gap-2 p-3 text-start transition ${filter === b ? "ring-2 ring-navy" : ""}`}>
            <span className={`grid h-9 w-9 place-items-center rounded-xl ${BUCKET_STYLE[b].tone}`}>{BUCKET_STYLE[b].icon}</span>
            <span><span className="block text-xl font-bold leading-none">{counts[b]}</span><span className="text-xs text-muted">{BUCKET_LABELS[b]}</span></span>
          </button>
        ))}
      </div>

      <div className="flex flex-wrap gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute start-3 top-3.5 h-4 w-4 text-muted" />
          <input className="input ps-9" placeholder="بحث بالاسم أو الجوال…" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <select className="input w-32" value={team} onChange={(e) => setTeam(Number(e.target.value))}>
          <option value={0}>كل الفرق</option>
          {Array.from({ length: course?.teams_count ?? 1 }, (_, i) => i + 1).map((t) => <option key={t} value={t}>الفريق {t}</option>)}
        </select>
        {filter !== "all" && <button className="btn-ghost btn-sm" onClick={() => setFilter("all")}>إلغاء التصفية: {BUCKET_LABELS[filter]}</button>}
      </div>

      <div className="card divide-y divide-sand overflow-hidden">
        {parts.loading && !parts.data && <Spinner />}
        {shown.map((p) => {
          const a = attOf.get(p.id);
          const l = lastOf.get(p.id);
          return (
            <div key={p.id} className="flex items-center gap-3 p-3">
              <Link href={`/journey/participant?id=${p.id}`} className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="font-semibold">{p.full_name}</span>
                  <span className="text-xs text-muted">ف{p.team}</span>
                  <Badge tone={p.rsvp === "confirmed" ? "forest" : p.rsvp === "declined" ? "danger" : p.rsvp === "no_response" ? "desert" : "muted"}>{RSVP_LABELS[p.rsvp ?? "pending"]}</Badge>
                  {p.final_confirmed_at && <Badge tone="forest">تأكيد نهائي</Badge>}
                  {a && <Badge tone={a.status === "present" ? "forest" : "danger"}>{a.status === "present" ? "حضر" : "غاب"}</Badge>}
                  {(p.needs_human || taskOf.has(p.id)) && <Badge tone="danger">يحتاج متابعة</Badge>}
                  {p.opted_out && <Badge tone="muted">أوقف الرسائل</Badge>}
                  {!p.consent_whatsapp && <Badge tone="warn">بدون موافقة</Badge>}
                </div>
                <div className="mt-0.5 text-xs text-muted">
                  {p.decline_reason ? `السبب: ${p.decline_reason} · ` : ""}
                  {l ? `آخر تواصل ${l.direction === "in" ? "منه" : "إليه"}: ${fmtRiyadh(l.created_at)}` : "لا يوجد تواصل بعد"}
                </div>
              </Link>
              <button className="rounded-xl p-2 hover:bg-sand-light" aria-label="إجراءات" onClick={() => setMenu(p)}><MoreVertical className="h-5 w-5" /></button>
            </div>
          );
        })}
        {parts.data && !shown.length && <p className="p-6 text-center text-sm text-muted">لا يوجد مشاركون في هذا التصنيف.</p>}
      </div>

      <Modal open={!!menu} onClose={() => setMenu(null)} title={menu?.full_name ?? ""}>
        {menu && (
          <div className="grid gap-2">
            <Link className="btn-ghost justify-start" href={`/journey/participant?id=${menu.id}`}><MessageCircle className="h-5 w-5" /> فتح الرحلة والمحادثة</Link>
            <button className="btn-ghost justify-start" onClick={() => { void act({ action: "resend", participant_id: menu.id, kind: "invitation" }); setMenu(null); }}><Bell className="h-5 w-5" /> إعادة إرسال الدعوة</button>
            <button className="btn-ghost justify-start" onClick={() => { void act({ action: "resend", participant_id: menu.id, kind: "reminder2" }); setMenu(null); }}><Bell className="h-5 w-5" /> إعادة إرسال التذكير الأخير</button>
            <button className="btn-ghost justify-start" disabled={!s?.voice_calls_enabled} onClick={() => { void act({ action: "schedule_call", participant_id: menu.id }); setMenu(null); }}>
              <Phone className="h-5 w-5" /> جدولة اتصال آلي {!s?.voice_calls_enabled && <span className="text-xs text-muted">(متوقف من الإعدادات)</span>}
            </button>
            <button className="btn-ghost justify-start" onClick={() => { setNote({ p: menu, text: "", kind: "mark_contacted" }); setMenu(null); }}><UserCheck className="h-5 w-5" /> تم التواصل يدويًا</button>
            <button className="btn-ghost justify-start" onClick={() => { setNote({ p: menu, text: "", kind: "note" }); setMenu(null); }}><MessageCircle className="h-5 w-5" /> إضافة ملاحظة</button>
          </div>
        )}
      </Modal>

      <Modal open={!!note} onClose={() => setNote(null)} title={note?.kind === "note" ? "ملاحظة داخلية" : "تسجيل تواصل يدوي"}
        footer={<><button className="btn-primary flex-1" onClick={() => { if (note) void act({ action: note.kind, participant_id: note.p.id, text: note.text }); setNote(null); }}>حفظ</button><button className="btn-ghost" onClick={() => setNote(null)}>إلغاء</button></>}>
        <p className="mb-2 text-sm text-muted">{note?.p.full_name}</p>
        <textarea className="input min-h-[110px]" value={note?.text ?? ""} placeholder={note?.kind === "note" ? "اكتب الملاحظة…" : "ماذا تم في التواصل؟ (اختياري)"} onChange={(e) => note && setNote({ ...note, text: e.target.value })} />
      </Modal>

      {course && logi && <LogisticsModal course={course} canEdit={!!profile} onClose={() => setLogi(false)} onSaved={() => { setLogi(false); void courses.reload(); }} />}
    </div>
  );
}

function pickDefault(cs: Course[]) {
  if (!cs.length) return null;
  const today = new Date().toISOString().slice(0, 10);
  const upcoming = [...cs].filter((c) => c.start_date >= today).sort((a, b) => a.start_date.localeCompare(b.start_date));
  return (upcoming[0] ?? cs[0]).id;
}

function LogisticsModal({ course, onClose, onSaved }: { course: Course; canEdit: boolean; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const people = useCached<Profile[]>("profiles", () => sb().from("profiles").select("*").eq("active", true).order("full_name"));
  const [f, setF] = useState({
    bus_time: course.bus_time?.slice(0, 5) ?? "", meeting_point: course.meeting_point ?? "", meeting_map_url: course.meeting_map_url ?? "",
    emergency_contact: course.emergency_contact ?? "", packing_list: course.packing_list ?? "", camp_rules: course.camp_rules ?? "",
    family_updates: !!course.family_updates, journey_enabled: course.journey_enabled !== false, coordinator_id: course.coordinator_id ?? "",
  });
  const save = async () => {
    const { error } = await sb().from("courses").update({ ...f, bus_time: f.bus_time || null, coordinator_id: f.coordinator_id || null }).eq("id", course.id);
    if (error) return toast(error.message, "err");
    toast("تم حفظ تفاصيل الرحلة ✓");
    onSaved();
  };
  const bulk = async (v: Record<string, boolean>) => {
    if (!confirm("تأكيد تسجيل الموافقة لكل مشاركي الدورة؟")) return;
    const { error } = await sb().from("participants").update(v).eq("course_id", course.id).eq("opted_out", false);
    if (error) return toast(error.message, "err");
    toast("تم تسجيل الموافقة ✓");
    onSaved();
  };
  return (
    <Modal open onClose={onClose} title="تفاصيل الرحلة للرسائل" footer={<><button className="btn-primary flex-1" onClick={save}>حفظ</button><button className="btn-ghost" onClick={onClose}>إلغاء</button></>}>
      <div className="grid gap-3">
        <div className="grid grid-cols-2 gap-3">
          <Field label="موعد الباص"><input type="time" className="input" value={f.bus_time} onChange={(e) => setF({ ...f, bus_time: e.target.value })} /></Field>
          <Field label="المنسق المسؤول">
            <select className="input" value={f.coordinator_id} onChange={(e) => setF({ ...f, coordinator_id: e.target.value })}>
              <option value="">— كل المنسقين —</option>
              {(people.data ?? []).filter((p) => p.role === "coordinator" || p.role === "admin").map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}
            </select>
          </Field>
        </div>
        <Field label="نقطة التجمع"><input className="input" value={f.meeting_point} onChange={(e) => setF({ ...f, meeting_point: e.target.value })} placeholder="مثال: بوابة 3 — جامعة الملك سعود" /></Field>
        <Field label="رابط الموقع (Google Maps)"><input className="input" dir="ltr" value={f.meeting_map_url} onChange={(e) => setF({ ...f, meeting_map_url: e.target.value })} placeholder="https://maps.app.goo.gl/…" /></Field>
        <Field label="رقم الطوارئ"><input className="input" dir="ltr" value={f.emergency_contact} onChange={(e) => setF({ ...f, emergency_contact: e.target.value })} /></Field>
        <Field label="قائمة التجهيز الشخصية"><textarea className="input min-h-[90px]" value={f.packing_list} onChange={(e) => setF({ ...f, packing_list: e.target.value })} placeholder={"• حذاء مشي مغلق\n• قبعة وواقي شمس"} /></Field>
        <Field label="تعليمات المعسكر"><textarea className="input min-h-[80px]" value={f.camp_rules} onChange={(e) => setF({ ...f, camp_rules: e.target.value })} /></Field>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.family_updates} onChange={(e) => setF({ ...f, family_updates: e.target.checked })} /> تحديث يومي قصير لولي الأمر أثناء المعسكر (لمن وافق)</label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.journey_enabled} onChange={(e) => setF({ ...f, journey_enabled: e.target.checked })} /> تفعيل الرسائل التلقائية لهذه الدورة</label>
        <div className="rounded-xl bg-sand-light p-3 text-sm">
          <div className="mb-2 font-semibold">موافقات المشاركين (جماعي)</div>
          <p className="mb-2 text-xs text-muted">استخدمها فقط إذا وقّع المشاركون نموذج التسجيل بالموافقة. يمكن تعديل كل مشارك من صفحته. من أرسل «إيقاف» لا يتأثر.</p>
          <div className="flex flex-wrap gap-2">
            <button className="btn-ghost btn-sm" onClick={() => bulk({ consent_whatsapp: true })}>موافقة واتساب للجميع</button>
            <button className="btn-ghost btn-sm" onClick={() => bulk({ consent_calls: true })}>موافقة الاتصال للجميع</button>
            <button className="btn-ghost btn-sm" onClick={() => bulk({ consent_family: true })}>موافقة تحديث الأهل للجميع</button>
          </div>
        </div>
      </div>
    </Modal>
  );
}
