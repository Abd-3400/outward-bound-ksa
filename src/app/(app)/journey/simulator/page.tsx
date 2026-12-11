"use client";
import { useEffect, useRef, useState } from "react";
import { Clock, FlaskConical, Phone, Play, RotateCcw, Send, Smartphone } from "lucide-react";
import { RoleGate } from "@/components/AppShell";
import { Bubble } from "@/components/JourneyBubble";
import { Badge, PageHeader, useToast } from "@/components/ui";
import { EmptyState, Spinner } from "@/components/brand";
import { useAuth } from "@/lib/auth";
import { useCached, useQueryParam } from "@/lib/hooks";
import { sb } from "@/lib/supabase";
import { journeyAction } from "@/lib/journey/client";
import { CALL_OUTCOME_LABELS, RSVP_LABELS, addDaysISO, departureAt, fmtRiyadh, riyadhAt, riyadhParts } from "@/lib/journey/shared";
import type { Course, JourneyCall, JourneyMessage, JourneySettings, Participant } from "@/lib/types";

export default function SimulatorPage() {
  return (
    <RoleGate roles={["admin", "coordinator"]}>
      <Simulator />
    </RoleGate>
  );
}

function Simulator() {
  const courseId = useQueryParam("course");
  const toast = useToast();
  const { profile } = useAuth();
  const settings = useCached<JourneySettings>("journey:settings", () => sb().from("journey_settings").select("*").eq("id", 1).single());
  const course = useCached<Course>(courseId ? "course:" + courseId : null, () => sb().from("courses").select("*").eq("id", courseId!).single());
  const parts = useCached<Participant[]>(courseId ? "journey:parts:" + courseId : null, () => sb().from("participants").select("*").eq("course_id", courseId!).order("team").order("full_name"));
  const calls = useCached<JourneyCall[]>(courseId ? "sim:calls:" + courseId : null, () => sb().from("journey_calls").select("*").eq("course_id", courseId!).in("status", ["scheduled", "in_progress"]).order("scheduled_for"));
  const [pid, setPid] = useState<string | null>(null);
  const msgs = useCached<JourneyMessage[]>(pid ? "sim:msgs:" + pid : null, () => sb().from("journey_messages").select("*").eq("participant_id", pid!).eq("channel", "whatsapp").order("created_at"));
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [clock, setClock] = useState("");
  const bottom = useRef<HTMLDivElement>(null);

  useEffect(() => { if (!pid && parts.data?.length) setPid(parts.data[0].id); }, [pid, parts.data]);
  useEffect(() => bottom.current?.scrollIntoView({ block: "end" }), [msgs.data?.length]);
  const s = settings.data;
  const offset = s?.simulation_mode ? s.sim_clock_offset_minutes ?? 0 : 0;
  const simNow = new Date(Date.now() + offset * 60000);
  useEffect(() => {
    const r = riyadhParts(simNow);
    setClock(`${r.date}T${String(r.h).padStart(2, "0")}:${String(r.min).padStart(2, "0")}`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offset]);

  if (!courseId) return <EmptyState title="اختر دورة من صفحة المتابعة" />;
  if (!s || !course.data || !parts.data) return <Spinner />;
  if (!s.simulation_mode) return <EmptyState title="وضع المحاكاة متوقف" hint="المحاكي متاح فقط عندما يكون وضع المحاكاة مفعّلًا من إعدادات الرحلة." />;
  const C = course.data;
  const P = parts.data.find((x) => x.id === pid) ?? null;
  const isAdmin = profile?.role === "admin";

  const run = async (body: Record<string, unknown>, ok?: string) => {
    setBusy(true);
    try {
      const r = await journeyAction(body);
      if (ok || r.message) toast(ok ?? r.message!);
      await Promise.all([settings.reload(), parts.reload(), calls.reload(), msgs.reload()]);
      return r;
    } catch (e) {
      toast((e as Error).message, "err");
    } finally {
      setBusy(false);
    }
  };
  const setClockTo = async (d: Date) => {
    await run({ action: "sim_clock", at: d.toISOString() }, `الساعة المحاكاة: ${fmtRiyadh(d)}`);
  };
  const tick = async () => {
    const r = await run({ action: "tick" });
    if (r) toast(Object.keys(r.stats ?? {}).length ? `المحرك: ${Object.entries(r.stats ?? {}).map(([k, v]) => `${k}×${v}`).join("، ")}` : "المحرك: لا يوجد شيء مستحق الآن");
  };
  const dep = departureAt(C);
  const jumps: [string, Date][] = [
    ["قبل الرحلة بـ 10 أيام", riyadhAt(addDaysISO(C.start_date, -10), "09:00")],
    ["بعد يومين ونصف", new Date(simNow.getTime() + 60 * 3600_000)],
    ["قبل الرحلة بـ 3 أيام", riyadhAt(addDaysISO(C.start_date, -3), "10:30")],
    ["قبل الرحلة بيوم", riyadhAt(addDaysISO(C.start_date, -1), "10:30")],
    ["مساء قبل الرحلة", riyadhAt(addDaysISO(C.start_date, -1), "20:30")],
    ["يوم الانطلاق", new Date(dep.getTime() + 30 * 60000)],
    ["مساء اليوم الأول", riyadhAt(C.start_date, "18:30")],
    ["نهاية المعسكر", riyadhAt(addDaysISO(C.start_date, C.days - 1), "15:00")],
    ["بعد المعسكر بيومين", riyadhAt(addDaysISO(C.start_date, C.days + 1), "10:30")],
  ];

  return (
    <div className="space-y-4 pb-10">
      <PageHeader title="المحاكي" subtitle={`${C.name} — جرّب رحلة المشارك كاملة دون إرسال أي رسالة حقيقية`} back={`/journey?course=${C.id}`} />

      <div className="card space-y-3 border-2 border-desert-light p-4">
        <div className="flex flex-wrap items-center gap-2">
          <FlaskConical className="h-5 w-5 text-desert" />
          <b>الساعة المحاكاة:</b> <span className="font-semibold text-navy">{fmtRiyadh(simNow)}</span>
          {offset !== 0 && <Badge tone="warn">مُزاحة</Badge>}
          <div className="ms-auto flex gap-2">
            <button className="btn-primary btn-sm" disabled={busy} onClick={tick}><Play className="h-4 w-4" /> تشغيل المحرك</button>
            {isAdmin && <button className="btn-ghost btn-sm" disabled={busy} onClick={() => { if (confirm("إعادة رحلة كل المشاركين في هذه الدورة إلى البداية؟ (تُحذف رسائل المحاكاة والمهام)")) void run({ action: "sim_reset", course_id: C.id }); }}><RotateCcw className="h-4 w-4" /> إعادة الدورة للبداية</button>}
          </div>
        </div>
        {isAdmin ? (
          <>
            <div className="flex flex-wrap items-center gap-2">
              <Clock className="h-4 w-4 text-muted" />
              <input type="datetime-local" className="input w-auto" value={clock} onChange={(e) => setClock(e.target.value)} />
              <button className="btn-ghost btn-sm" disabled={busy} onClick={() => { const [d, t] = clock.split("T"); void setClockTo(riyadhAt(d, t)); }}>ضبط الساعة (توقيت الرياض)</button>
              <button className="btn-ghost btn-sm" disabled={busy || offset === 0} onClick={() => run({ action: "sim_clock", offset_minutes: 0 }, "عادت الساعة إلى الوقت الحقيقي")}>الوقت الحقيقي</button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {jumps.map(([l, d]) => <button key={l} className="chip bg-sand-light text-xs" disabled={busy} onClick={() => setClockTo(d)}>{l}</button>)}
              <button className="chip bg-sand-light text-xs" disabled={busy} onClick={() => setClockTo(new Date(simNow.getTime() + 3600_000))}>+ ساعة</button>
              <button className="chip bg-sand-light text-xs" disabled={busy} onClick={() => setClockTo(new Date(simNow.getTime() + 4 * 3600_000))}>+ 4 ساعات</button>
              <button className="chip bg-sand-light text-xs" disabled={busy} onClick={() => setClockTo(new Date(simNow.getTime() + 24 * 3600_000))}>+ يوم</button>
            </div>
            <p className="text-xs text-muted">حرّك الساعة ثم اضغط «تشغيل المحرك» لترى ما يُرسل في كل مرحلة. يعمل المحرك تلقائيًا كل 10 دقائق أيضًا.</p>
          </>
        ) : (
          <p className="text-xs text-muted">تحريك الساعة متاح للمدير فقط.</p>
        )}
      </div>

      {(calls.data ?? []).length > 0 && (
        <div className="card p-4">
          <div className="mb-2 flex items-center gap-2 font-bold text-navy"><Phone className="h-5 w-5" /> اتصالات آلية</div>
          {(calls.data ?? []).map((c) => {
            const cp = parts.data!.find((x) => x.id === c.participant_id);
            return (
              <div key={c.id} className="mb-2 rounded-xl bg-sand-light p-3 text-sm">
                <div className="mb-2 flex flex-wrap items-center gap-2">
                  <b>{cp?.full_name}</b> <span className="text-muted">المحاولة {c.attempt}</span>
                  <Badge tone={c.status === "in_progress" ? "desert" : "muted"}>{c.status === "in_progress" ? "📞 يرن الآن" : `مجدول ${fmtRiyadh(c.scheduled_for)}`}</Badge>
                </div>
                {c.status === "in_progress" ? (
                  <div className="flex flex-wrap gap-1.5">
                    <span className="text-xs text-muted">نتيجة المكالمة:</span>
                    {Object.entries(CALL_OUTCOME_LABELS).map(([k, l]) => <button key={k} className="chip bg-white text-xs" disabled={busy} onClick={() => run({ action: "sim_call_result", call_id: c.id, outcome: k }, `نتيجة الاتصال: ${l}`)}>{l}</button>)}
                  </div>
                ) : (
                  <p className="text-xs text-muted">يبدأ الاتصال عند تشغيل المحرك بعد موعده (خارج ساعات الهدوء).</p>
                )}
              </div>
            );
          })}
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
        <div className="card max-h-[640px] overflow-y-auto p-2">
          {parts.data.map((x) => (
            <button key={x.id} onClick={() => setPid(x.id)} className={`flex w-full items-center justify-between rounded-xl px-3 py-2 text-start text-sm ${x.id === pid ? "bg-navy text-white" : "hover:bg-sand-light"}`}>
              <span>{x.full_name}</span>
              <span className={`text-[11px] ${x.id === pid ? "text-sand" : "text-muted"}`}>{RSVP_LABELS[x.rsvp ?? "pending"]}</span>
            </button>
          ))}
        </div>

        <div className="mx-auto w-full max-w-md">
          <div className="overflow-hidden rounded-[2rem] border-8 border-ink bg-ink shadow-xl">
            <div className="flex items-center gap-2 bg-[#075E54] px-4 py-3 text-white">
              <Smartphone className="h-5 w-5" />
              <div className="leading-tight"><div className="font-semibold">أوتوورد باوند السعودية</div><div className="text-[11px] opacity-80">جوال {P?.full_name ?? ""} (محاكاة)</div></div>
            </div>
            <div className="h-[460px] space-y-2 overflow-y-auto bg-[#ECE5DD] p-3">
              {(msgs.data ?? []).map((m) => (
                <Bubble key={m.id} m={{ ...m, direction: m.direction === "out" ? "in" : "out" }} onButton={m.direction === "out" && P ? (b) => run({ action: "sim_inbound", participant_id: P.id, button: b }) : undefined} />
              ))}
              {!msgs.data?.length && <p className="pt-16 text-center text-sm text-muted">لا توجد رسائل لهذا المشارك بعد.<br />حرّك الساعة وشغّل المحرك لإرسال الدعوة.</p>}
              <div ref={bottom} />
            </div>
            <div className="flex gap-2 bg-white p-2">
              <input className="input flex-1" placeholder="اكتب كالمشارك… (جرّب: إيقاف)" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && text.trim() && P) { void run({ action: "sim_inbound", participant_id: P.id, text }).then(() => setText("")); } }} />
              <button className="btn-secondary" disabled={busy || !text.trim() || !P} onClick={() => P && run({ action: "sim_inbound", participant_id: P.id, text }).then(() => setText(""))} aria-label="إرسال"><Send className="h-5 w-5" /></button>
            </div>
          </div>
          <p className="mt-2 text-center text-xs text-muted">الرسائل هنا من منظور المشارك: الأزرار قابلة للضغط، والرد الذكي يعمل فعليًا.</p>
        </div>
      </div>
    </div>
  );
}
