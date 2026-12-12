import { NextResponse } from "next/server";
import { limit } from "@/lib/ratelimit";
import { loadCtx, audit, render } from "@/lib/journey/server/context";
import { staff } from "@/lib/journey/server/auth";
import { sendWhatsApp, logEvent } from "@/lib/journey/server/messaging";
import { handleInbound } from "@/lib/journey/server/inbound";
import { finishCall, scheduleCall, simulatedTranscript } from "@/lib/journey/server/calls";
import { tick } from "@/lib/journey/server/engine";
import { BUTTONS, DECLINE_REASONS, RSVP_LABELS } from "@/lib/journey/shared";
import type { Course, JourneyCall, Participant, Rsvp } from "@/lib/types";

export const maxDuration = 120;
export const dynamic = "force-dynamic";

const RESENDABLE: Record<string, { label: string; buttons?: { id: string; title: string }[] }> = {
  invitation: { label: "الدعوة", buttons: BUTTONS.rsvp },
  reminder1: { label: "التذكير الأول" },
  reminder2: { label: "التذكير الثاني", buttons: BUTTONS.final },
  report_link: { label: "رابط التقرير" },
  feedback: { label: "استبيان التقييم" },
};
const SEND_ERRORS: Record<string, string> = {
  no_consent: "لا توجد موافقة على رسائل واتساب لهذا المشارك",
  opted_out: "أوقف المشارك الرسائل التلقائية",
  no_phone: "لا يوجد رقم جوال",
  quiet_hours: "ساعات الهدوء — لا تُرسل رسائل الآن",
  duplicate: "أُرسلت مسبقًا",
};

type Body = {
  action: string;
  participant_id?: string;
  course_id?: string;
  call_id?: string;
  kind?: string;
  text?: string;
  button?: string;
  outcome?: string;
  rsvp?: Rsvp;
  reason?: string;
  at?: string;
  offset_minutes?: number;
};

export async function POST(req: Request) {
  const rl = await limit(req, "journey-action", 60, 60); if (rl) return rl;
  const me = await staff(req);
  if (!me) return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
  const b = (await req.json().catch(() => ({}))) as Body;
  const ctx = await loadCtx();
  const sim = ctx.settings.simulation_mode;
  const fail = (error: string, status = 400) => NextResponse.json({ error }, { status });

  let p: Participant | null = null;
  let c: Course | null = null;
  if (b.participant_id) {
    ({ data: p } = await ctx.db.from("participants").select("*").eq("id", b.participant_id).maybeSingle<Participant>());
    if (!p) return fail("المشارك غير موجود", 404);
    ({ data: c } = await ctx.db.from("courses").select("*").eq("id", p.course_id).single<Course>());
  }
  const need = () => {
    if (!p || !c) throw new Error("participant_id مطلوب");
    return { p, c };
  };

  try {
    switch (b.action) {
      // ------------------------------------------------ staff actions
      case "resend": {
        const { p, c } = need();
        const def = RESENDABLE[b.kind ?? ""];
        if (!def) return fail("نوع الرسالة غير معروف");
        const r = await sendWhatsApp(ctx, { participant: p, course: c, kind: b.kind!, automated: true, buttons: def.buttons, sentBy: me.id, dedupeKey: `${b.kind}:${p.id}:manual:${Date.now()}` });
        if (r.status === "failed") return fail(`فشل الإرسال: ${r.error}`);
        if (r.status !== "sent" && r.status !== "simulated") return fail(SEND_ERRORS[r.status] ?? r.status);
        await audit(ctx.db, "participants", p.id, `resend:${b.kind}`, me.id);
        return NextResponse.json({ ok: true, status: r.status, message: `أُعيد إرسال ${def.label}${r.status === "simulated" ? " (محاكاة)" : ""}` });
      }
      case "reply": {
        const { p, c } = need();
        if (!b.text?.trim()) return fail("اكتب الرسالة");
        const r = await sendWhatsApp(ctx, { participant: p, course: c, kind: "staff_reply", body: b.text.trim().slice(0, 4000), automated: false, sentBy: me.id });
        if (r.status === "failed") return fail(`فشل الإرسال: ${r.error}`);
        if (r.status !== "sent" && r.status !== "simulated") return fail(SEND_ERRORS[r.status] ?? r.status);
        return NextResponse.json({ ok: true, status: r.status });
      }
      case "schedule_call": {
        const { p, c } = need();
        if (!ctx.settings.voice_calls_enabled) return fail("الاتصال الآلي متوقف من الإعدادات");
        if (!p.consent_calls) return fail("لا توجد موافقة على الاتصال الآلي لهذا المشارك");
        if (p.opted_out) return fail("أوقف المشارك التواصل التلقائي");
        const id = await scheduleCall(ctx, p, c, { reason: "manual", askKey: `manual:${Date.now()}`, createdBy: me.id });
        if (!id) return fail("يوجد اتصال مجدول أو جارٍ لهذا المشارك");
        return NextResponse.json({ ok: true, message: "تمت جدولة الاتصال — يبدأ في التشغيل القادم" });
      }
      case "mark_contacted": {
        const { p, c } = need();
        await ctx.db.from("participants").update({ contacted_manually_at: ctx.now.toISOString(), needs_human: false }).eq("id", p.id);
        await logEvent(ctx, { courseId: c.id, participantId: p.id, channel: "note", kind: "manual_contact", body: `تم التواصل يدويًا${b.text ? `: ${b.text}` : ""}`, sentBy: me.id });
        await ctx.db.from("staff_tasks").update({ status: "done", done_at: ctx.now.toISOString(), done_by: me.id }).eq("participant_id", p.id).neq("status", "done").in("kind", ["no_response", "call_failed", "human_request", "escalation"]);
        return NextResponse.json({ ok: true, message: "سُجّل التواصل اليدوي" });
      }
      case "note": {
        const { p, c } = need();
        if (!b.text?.trim()) return fail("اكتب الملاحظة");
        await logEvent(ctx, { courseId: c.id, participantId: p.id, channel: "note", kind: "note", body: b.text.trim().slice(0, 2000), sentBy: me.id });
        return NextResponse.json({ ok: true, message: "أُضيفت الملاحظة" });
      }
      case "set_rsvp": {
        const { p, c } = need();
        if (!b.rsvp || !(b.rsvp in RSVP_LABELS)) return fail("حالة غير صالحة");
        await ctx.db.from("participants").update({ rsvp: b.rsvp, rsvp_at: ctx.now.toISOString(), ...(b.rsvp === "declined" ? { decline_reason: b.reason || p.decline_reason || "عبر الموظف" } : {}) }).eq("id", p.id);
        await logEvent(ctx, { courseId: c.id, participantId: p.id, channel: "note", kind: "note", body: `غيّر الموظف الحالة إلى: ${RSVP_LABELS[b.rsvp]}${b.reason ? ` (${b.reason})` : ""}`, sentBy: me.id });
        return NextResponse.json({ ok: true, message: "تم تحديث الحالة" });
      }
      case "resolve": {
        const { p } = need();
        await ctx.db.from("participants").update({ needs_human: false }).eq("id", p.id);
        return NextResponse.json({ ok: true });
      }
      case "tick": {
        const stats = await tick(ctx);
        await audit(ctx.db, "journey", null, "tick", me.id, { now: ctx.now.toISOString(), stats });
        return NextResponse.json({ ok: true, now: ctx.now.toISOString(), stats });
      }

      // ------------------------------------------------ simulator (simulation mode only)
      case "sim_inbound": {
        if (!sim) return fail("متاح في وضع المحاكاة فقط");
        const { p, c } = need();
        if (!b.button && !b.text?.trim()) return fail("اختر زرًا أو اكتب رسالة");
        const btnTitle = b.button ? [...BUTTONS.rsvp, ...BUTTONS.final, ...DECLINE_REASONS].find((x) => x.id === b.button)?.title : undefined;
        const res = await handleInbound(ctx, p, c, b.button ? { type: "button", id: b.button, text: btnTitle ?? b.text ?? b.button } : { type: "text", text: b.text!.trim().slice(0, 2000) });
        await audit(ctx.db, "simulator", p.id, `inbound:${b.button ?? "text"}`, me.id);
        return NextResponse.json({ ok: true, ...res });
      }
      case "sim_call_result": {
        if (!sim) return fail("متاح في وضع المحاكاة فقط");
        const { data: call } = await ctx.db.from("journey_calls").select("*").eq("id", b.call_id ?? "").maybeSingle<JourneyCall>();
        if (!call) return fail("الاتصال غير موجود", 404);
        if (call.status !== "in_progress") return fail("الاتصال ليس جاريًا");
        const [{ data: cp }, { data: cc }] = await Promise.all([
          ctx.db.from("participants").select("*").eq("id", call.participant_id).single<Participant>(),
          ctx.db.from("courses").select("*").eq("id", call.course_id).single<Course>(),
        ]);
        const outcome = b.outcome ?? "no_answer";
        await finishCall(ctx, call, { outcome, summary: b.reason, transcript: simulatedTranscript(outcome, cp!, cc!, render(ctx, "call_script", cp!, cc!)) });
        await audit(ctx.db, "simulator", call.participant_id, `call:${outcome}`, me.id);
        return NextResponse.json({ ok: true });
      }
      case "sim_clock": {
        if (me.role !== "admin") return fail("للمدير فقط", 403);
        if (!sim) return fail("متاح في وضع المحاكاة فقط");
        const offset = b.at ? Math.round((new Date(b.at).getTime() - Date.now()) / 60000) : Math.round(b.offset_minutes ?? 0);
        await ctx.db.from("journey_settings").update({ sim_clock_offset_minutes: offset, updated_at: new Date().toISOString(), updated_by: me.id }).eq("id", 1);
        await audit(ctx.db, "journey_settings", "1", "sim_clock", me.id, { offset_minutes: offset });
        return NextResponse.json({ ok: true, now: new Date(Date.now() + offset * 60000).toISOString() });
      }
      case "sim_reset": {
        if (me.role !== "admin") return fail("للمدير فقط", 403);
        if (!sim) return fail("متاح في وضع المحاكاة فقط");
        if (!b.course_id) return fail("course_id مطلوب");
        const { data: ps } = await ctx.db.from("participants").select("id").eq("course_id", b.course_id);
        const pids = (ps ?? []).map((x) => x.id as string);
        await Promise.all([
          ctx.db.from("journey_messages").delete().eq("course_id", b.course_id),
          ctx.db.from("journey_calls").delete().eq("course_id", b.course_id),
          ctx.db.from("staff_tasks").delete().eq("course_id", b.course_id),
          ctx.db.from("bus_attendance").delete().eq("course_id", b.course_id),
          ctx.db.from("feedback_responses").delete().eq("course_id", b.course_id),
          ctx.db.from("reports").update({ sent_at: null }).eq("course_id", b.course_id),
        ]);
        for (const pid of pids) await ctx.db.from("notifications").delete().like("link", `%id=${pid}%`);
        await ctx.db.from("notifications").delete().like("dedupe_key", "summary:%");
        await ctx.db.from("journey_settings").update({ last_daily_summary: null }).eq("id", 1);
        await ctx.db.from("participants").update({ rsvp: "pending", rsvp_at: null, decline_reason: null, final_confirmed_at: null, needs_human: false, contacted_manually_at: null, opted_out: false, opted_out_at: null }).eq("course_id", b.course_id);
        await audit(ctx.db, "simulator", b.course_id, "reset_course", me.id);
        return NextResponse.json({ ok: true, message: "أُعيدت رحلة المشاركين لهذه الدورة إلى البداية" });
      }
      default:
        return fail("إجراء غير معروف");
    }
  } catch (e) {
    return fail((e as Error).message, 500);
  }
}
