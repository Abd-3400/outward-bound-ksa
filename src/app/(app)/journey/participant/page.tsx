"use client";
import { useEffect, useRef, useState } from "react";
import { Check, CircleDashed, Phone, Send, ShieldCheck, StickyNote, AlertTriangle, MinusCircle, UserCheck } from "lucide-react";
import { RoleGate } from "@/components/AppShell";
import { Bubble } from "@/components/JourneyBubble";
import { Badge, Modal, PageHeader, useToast } from "@/components/ui";
import { EmptyState, Spinner } from "@/components/brand";
import { useCached, useQueryParam } from "@/lib/hooks";
import { sb } from "@/lib/supabase";
import { journeyAction } from "@/lib/journey/client";
import {
  CALL_OUTCOME_LABELS, CALL_STATUS_LABELS, RSVP_LABELS, TASK_KIND_LABELS, TASK_STATUS_LABELS, computeStages, fmtRiyadh, type StageState,
} from "@/lib/journey/shared";
import type { BusAttendance, Course, JourneyCall, JourneyMessage, JourneySettings, Participant, Rsvp, StaffTask } from "@/lib/types";

export default function ParticipantJourneyPage() {
  return (
    <RoleGate roles={["admin", "coordinator"]}>
      <Detail />
    </RoleGate>
  );
}

const STATE_ICON: Record<StageState, React.ReactNode> = {
  done: <Check className="h-4 w-4" />, current: <CircleDashed className="h-4 w-4" />, pending: <span className="h-2 w-2 rounded-full bg-sand-dark" />,
  skipped: <MinusCircle className="h-4 w-4" />, warn: <AlertTriangle className="h-4 w-4" />,
};
const STATE_TONE: Record<StageState, string> = {
  done: "bg-forest text-white", current: "bg-desert-light text-ink", pending: "bg-sand-light text-muted", skipped: "bg-sand-light text-sand-dark", warn: "bg-danger text-white",
};

function Detail() {
  const id = useQueryParam("id");
  const toast = useToast();
  const p = useCached<Participant>(id ? "jp:" + id : null, () => sb().from("participants").select("*").eq("id", id!).single());
  const course = useCached<Course>(p.data ? "course:" + p.data.course_id : null, () => sb().from("courses").select("*").eq("id", p.data!.course_id).single());
  const msgs = useCached<JourneyMessage[]>(id ? "jm:" + id : null, () => sb().from("journey_messages").select("*").eq("participant_id", id!).order("created_at"));
  const calls = useCached<JourneyCall[]>(id ? "jc:" + id : null, () => sb().from("journey_calls").select("*").eq("participant_id", id!).order("created_at", { ascending: false }));
  const att = useCached<BusAttendance | null>(id ? "ja:" + id : null, () => sb().from("bus_attendance").select("*").eq("participant_id", id!).maybeSingle());
  const rep = useCached<{ status: string } | null>(id ? "jr:" + id : null, () => sb().from("reports").select("status").eq("participant_id", id!).maybeSingle());
  const fb = useCached<{ created_at: string } | null>(id ? "jf:" + id : null, () => sb().from("feedback_responses").select("created_at").eq("participant_id", id!).maybeSingle());
  const tasks = useCached<StaffTask[]>(id ? "jt:" + id : null, () => sb().from("staff_tasks").select("*").eq("participant_id", id!).order("created_at", { ascending: false }));
  const settings = useCached<JourneySettings>("journey:settings", () => sb().from("journey_settings").select("*").eq("id", 1).single());
  const [reply, setReply] = useState("");
  const [busy, setBusy] = useState(false);
  const [modal, setModal] = useState<null | "rsvp" | "note" | "contacted">(null);
  const [text, setText] = useState("");
  const [rsvp, setRsvp] = useState<Rsvp>("confirmed");
  const [transcript, setTranscript] = useState<JourneyCall | null>(null);
  const bottom = useRef<HTMLDivElement>(null);

  useEffect(() => bottom.current?.scrollIntoView({ block: "end" }), [msgs.data?.length]);

  if (!id) return null;
  if (!p.data || !course.data) return p.error ? <EmptyState title="تعذّر فتح المشارك" hint={p.error} /> : <Spinner />;
  const P = p.data;
  const C = course.data;
  const s = settings.data;
  const now = new Date(Date.now() + (s?.simulation_mode ? (s.sim_clock_offset_minutes ?? 0) * 60000 : 0));
  const stages = computeStages({ participant: P, course: C, messages: msgs.data ?? [], calls: calls.data ?? [], attendance: att.data, reportApproved: rep.data?.status === "approved", feedbackAt: fb.data?.created_at, now });

  const reload = () => Promise.all([p.reload(), msgs.reload(), calls.reload(), tasks.reload()]);
  const act = async (body: Record<string, unknown>) => {
    setBusy(true);
    try {
      const r = await journeyAction({ participant_id: P.id, ...body });
      toast(r.message ?? "تم ✓");
      await reload();
      return true;
    } catch (e) {
      toast((e as Error).message, "err");
      return false;
    } finally {
      setBusy(false);
    }
  };
  const setConsent = async (patch: Partial<Participant>) => {
    const { error } = await sb().from("participants").update(patch).eq("id", P.id);
    if (error) return toast(error.message, "err");
    toast("تم الحفظ ✓");
    void p.reload();
  };

  return (
    <div className="space-y-4 pb-10">
      <PageHeader title={P.full_name} subtitle={`${C.name} · الفريق ${P.team} · ${P.phone ?? "بدون جوال"}`} back={`/journey?course=${C.id}`} />

      <div className="flex flex-wrap gap-1.5">
        <Badge tone={P.rsvp === "confirmed" ? "forest" : P.rsvp === "declined" ? "danger" : P.rsvp === "no_response" ? "desert" : "muted"}>{RSVP_LABELS[P.rsvp ?? "pending"]}</Badge>
        {P.decline_reason && <Badge tone="danger">السبب: {P.decline_reason}</Badge>}
        {P.needs_human && <Badge tone="danger">يحتاج متابعة موظف</Badge>}
        {P.opted_out && <Badge tone="muted">أوقف الرسائل التلقائية</Badge>}
        {P.contacted_manually_at && <Badge tone="navy">تواصل يدوي: {fmtRiyadh(P.contacted_manually_at)}</Badge>}
      </div>

      {/* Timeline */}
      <div className="card overflow-x-auto p-4">
        <ol className="flex min-w-[760px] items-start">
          {stages.map((st, i) => (
            <li key={st.key} className="relative flex-1 text-center">
              {i > 0 && <span className={`absolute end-1/2 top-4 h-0.5 w-full ${st.state === "pending" ? "bg-sand" : "bg-forest/40"}`} />}
              <span className={`relative z-10 mx-auto grid h-8 w-8 place-items-center rounded-full ${STATE_TONE[st.state]}`}>{STATE_ICON[st.state]}</span>
              <div className="mt-1.5 text-xs font-semibold">{i + 1}. {st.label}</div>
              {st.at && <div className="text-[10px] text-muted">{fmtRiyadh(st.at)}</div>}
              {st.note && <div className="text-[10px] text-desert">{st.note}</div>}
            </li>
          ))}
        </ol>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        {/* Conversation */}
        <div className="card flex flex-col lg:col-span-2">
          <div className="border-b border-sand p-3 font-bold text-navy">المحادثة وسجل التواصل</div>
          <div className="max-h-[560px] min-h-[300px] flex-1 space-y-2 overflow-y-auto bg-[#F3F5F4] p-3">
            {(msgs.data ?? []).map((m) => <Bubble key={m.id} m={m} />)}
            {!msgs.data?.length && <p className="py-10 text-center text-sm text-muted">لا توجد رسائل بعد.</p>}
            <div ref={bottom} />
          </div>
          <div className="flex gap-2 border-t border-sand p-3">
            <textarea className="input min-h-[44px] flex-1" rows={1} placeholder={P.consent_whatsapp ? "رد يدوي عبر واتساب…" : "لا توجد موافقة على واتساب"} disabled={!P.consent_whatsapp} value={reply} onChange={(e) => setReply(e.target.value)} />
            <button className="btn-primary" disabled={busy || !reply.trim()} onClick={async () => { if (await act({ action: "reply", text: reply })) setReply(""); }} aria-label="إرسال"><Send className="h-5 w-5" /></button>
          </div>
        </div>

        <div className="space-y-4">
          {/* Actions */}
          <div className="card space-y-2 p-4">
            <div className="mb-1 font-bold text-navy">إجراءات</div>
            <select className="input" defaultValue="" onChange={(e) => { if (e.target.value) void act({ action: "resend", kind: e.target.value }); e.target.value = ""; }}>
              <option value="">إعادة إرسال رسالة…</option>
              <option value="invitation">الدعوة</option>
              <option value="reminder1">التذكير الأول</option>
              <option value="reminder2">التذكير الثاني</option>
              <option value="report_link">رابط التقرير</option>
              <option value="feedback">استبيان التقييم</option>
            </select>
            <button className="btn-ghost btn-sm w-full" disabled={busy || !s?.voice_calls_enabled} onClick={() => act({ action: "schedule_call" })}><Phone className="h-4 w-4" /> جدولة اتصال آلي</button>
            <button className="btn-ghost btn-sm w-full" onClick={() => { setText(""); setModal("contacted"); }}><UserCheck className="h-4 w-4" /> تم التواصل يدويًا</button>
            <button className="btn-ghost btn-sm w-full" onClick={() => { setText(""); setModal("note"); }}><StickyNote className="h-4 w-4" /> ملاحظة داخلية</button>
            <button className="btn-ghost btn-sm w-full" onClick={() => { setRsvp(P.rsvp === "confirmed" ? "declined" : "confirmed"); setText(""); setModal("rsvp"); }}>تغيير حالة الحضور</button>
            {P.needs_human && <button className="btn-secondary btn-sm w-full" onClick={() => act({ action: "resolve" })}>تمت المتابعة</button>}
          </div>

          {/* Consent */}
          <div className="card space-y-2 p-4">
            <div className="mb-1 flex items-center gap-2 font-bold text-navy"><ShieldCheck className="h-5 w-5" /> الموافقات</div>
            {([["consent_whatsapp", "رسائل واتساب"], ["consent_calls", "الاتصال الآلي"], ["consent_family", "تحديثات العائلة"]] as const).map(([k, l]) => (
              <label key={k} className="flex items-center justify-between rounded-xl bg-sand-light px-3 py-2 text-sm">
                {l}
                <input type="checkbox" checked={!!P[k]} onChange={(e) => setConsent({ [k]: e.target.checked })} />
              </label>
            ))}
            <label className="flex items-center justify-between rounded-xl bg-sand-light px-3 py-2 text-sm">
              أوقف الرسائل («إيقاف»)
              <input type="checkbox" checked={!!P.opted_out} onChange={(e) => setConsent({ opted_out: e.target.checked, opted_out_at: e.target.checked ? new Date().toISOString() : null })} />
            </label>
            <GuardianFields p={P} onSave={setConsent} />
          </div>

          {/* Calls */}
          <div className="card p-4">
            <div className="mb-2 font-bold text-navy">الاتصالات الآلية</div>
            {(calls.data ?? []).map((c) => (
              <button key={c.id} onClick={() => setTranscript(c)} className="mb-2 block w-full rounded-xl bg-sand-light p-2.5 text-start text-sm">
                <div className="flex justify-between"><span>المحاولة {c.attempt}</span><Badge tone={c.outcome === "confirmed" ? "forest" : c.status === "scheduled" || c.status === "in_progress" ? "desert" : c.outcome === "declined" || c.status === "no_answer" || c.status === "failed" ? "danger" : "muted"}>{c.outcome ? CALL_OUTCOME_LABELS[c.outcome] : CALL_STATUS_LABELS[c.status]}</Badge></div>
                <div className="text-xs text-muted">{fmtRiyadh(c.started_at ?? c.scheduled_for)}{c.simulated ? " · محاكاة" : ""}</div>
              </button>
            ))}
            {!calls.data?.length && <p className="text-sm text-muted">لا توجد اتصالات.</p>}
          </div>

          {/* Tasks */}
          <div className="card p-4">
            <div className="mb-2 font-bold text-navy">المهام</div>
            {(tasks.data ?? []).map((t) => (
              <div key={t.id} className="mb-2 rounded-xl bg-sand-light p-2.5 text-sm">
                <div className="flex justify-between gap-2"><span className="font-semibold">{t.title}</span><Badge tone={t.status === "done" ? "forest" : "desert"}>{TASK_STATUS_LABELS[t.status]}</Badge></div>
                <div className="text-xs text-muted">{TASK_KIND_LABELS[t.kind] ?? t.kind} · {fmtRiyadh(t.created_at)}</div>
              </div>
            ))}
            {!tasks.data?.length && <p className="text-sm text-muted">لا توجد مهام.</p>}
          </div>
        </div>
      </div>

      <Modal open={modal === "note" || modal === "contacted"} onClose={() => setModal(null)} title={modal === "note" ? "ملاحظة داخلية" : "تسجيل تواصل يدوي"}
        footer={<><button className="btn-primary flex-1" disabled={busy} onClick={async () => { if (await act({ action: modal === "note" ? "note" : "mark_contacted", text })) setModal(null); }}>حفظ</button><button className="btn-ghost" onClick={() => setModal(null)}>إلغاء</button></>}>
        <textarea className="input min-h-[110px]" value={text} onChange={(e) => setText(e.target.value)} placeholder={modal === "note" ? "اكتب الملاحظة…" : "ماذا تم؟ (اختياري)"} />
      </Modal>
      <Modal open={modal === "rsvp"} onClose={() => setModal(null)} title="تغيير حالة الحضور"
        footer={<><button className="btn-primary flex-1" disabled={busy} onClick={async () => { if (await act({ action: "set_rsvp", rsvp, reason: text })) setModal(null); }}>حفظ</button><button className="btn-ghost" onClick={() => setModal(null)}>إلغاء</button></>}>
        <div className="mb-3 grid grid-cols-2 gap-2">
          {(Object.keys(RSVP_LABELS) as Rsvp[]).map((r) => <button key={r} className={`btn btn-sm ${rsvp === r ? "bg-navy text-white" : "bg-sand-light"}`} onClick={() => setRsvp(r)}>{RSVP_LABELS[r]}</button>)}
        </div>
        <input className="input" placeholder="السبب / ملاحظة (اختياري)" value={text} onChange={(e) => setText(e.target.value)} />
      </Modal>
      <Modal open={!!transcript} onClose={() => setTranscript(null)} title={`الاتصال — المحاولة ${transcript?.attempt ?? ""}`}>
        {transcript && (
          <div className="space-y-2 text-sm">
            <div className="flex flex-wrap gap-2"><Badge>{CALL_STATUS_LABELS[transcript.status]}</Badge>{transcript.outcome && <Badge tone="forest">{CALL_OUTCOME_LABELS[transcript.outcome]}</Badge>}{transcript.simulated && <Badge tone="warn">محاكاة</Badge>}</div>
            {transcript.summary && <p><b>الملخص:</b> {transcript.summary}</p>}
            <pre className="whitespace-pre-wrap rounded-xl bg-sand-light p-3 font-[inherit]">{transcript.transcript ?? "لا يوجد نص للمكالمة بعد."}</pre>
          </div>
        )}
      </Modal>
    </div>
  );
}

function GuardianFields({ p, onSave }: { p: Participant; onSave: (x: Partial<Participant>) => void }) {
  const [g, setG] = useState({ guardian_name: p.guardian_name ?? "", guardian_phone: p.guardian_phone ?? "", phone: p.phone ?? "" });
  const dirty = g.guardian_name !== (p.guardian_name ?? "") || g.guardian_phone !== (p.guardian_phone ?? "") || g.phone !== (p.phone ?? "");
  return (
    <div className="space-y-2 pt-2">
      <input className="input" dir="ltr" placeholder="جوال المشارك" value={g.phone} onChange={(e) => setG({ ...g, phone: e.target.value })} />
      <input className="input" placeholder="اسم ولي الأمر / جهة الطوارئ" value={g.guardian_name} onChange={(e) => setG({ ...g, guardian_name: e.target.value })} />
      <input className="input" dir="ltr" placeholder="جوال ولي الأمر" value={g.guardian_phone} onChange={(e) => setG({ ...g, guardian_phone: e.target.value })} />
      {dirty && <button className="btn-primary btn-sm w-full" onClick={() => onSave({ guardian_name: g.guardian_name || null, guardian_phone: g.guardian_phone || null, phone: g.phone || null })}>حفظ البيانات</button>}
    </div>
  );
}
