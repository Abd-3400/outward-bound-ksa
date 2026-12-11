import "server-only";
import type { Course, CourseFaq, JourneyCall, Participant } from "@/lib/types";
import { waPhone } from "@/lib/format";
import { CALL_OUTCOME_LABELS, FAQ_LABEL, isQuiet, nextAllowed, fmtTime } from "../shared";
import { render, type Ctx } from "./context";
import { voice } from "./providers";
import { logEvent } from "./messaging";
import { createTask } from "./tasks";
import { notify } from "./notify";

export async function scheduleCall(
  ctx: Ctx,
  p: Participant,
  c: Course,
  o: { reason: string; askKey: string; attempt?: number; at?: Date; createdBy?: string | null },
) {
  const at = nextAllowed(o.at ?? ctx.now, ctx.settings.quiet_start, ctx.settings.quiet_end);
  const { data, error } = await ctx.db
    .from("journey_calls")
    .insert({
      course_id: c.id, participant_id: p.id, reason: o.reason, ask_key: o.askKey, attempt: o.attempt ?? 1, status: "scheduled",
      scheduled_for: at.toISOString(), simulated: ctx.settings.simulation_mode, created_by: o.createdBy ?? null, created_at: ctx.now.toISOString(),
    })
    .select("id")
    .single();
  if (error) return null; // a call is already scheduled or in progress
  return data.id as string;
}

export async function cancelOpenCalls(ctx: Ctx, participantId: string, why: string) {
  await ctx.db
    .from("journey_calls")
    .update({ status: "cancelled", summary: why, ended_at: ctx.now.toISOString() })
    .eq("participant_id", participantId)
    .eq("status", "scheduled");
}

async function agentInstructions(ctx: Ctx, p: Participant, c: Course) {
  const { data: faqs } = await ctx.db.from("course_faqs").select("*").or(`course_id.eq.${c.id},course_id.is.null`).order("sort_order");
  return `أنت مساعد صوتي ودود من "أوتوورد باوند السعودية" تتحدث بلهجة سعودية بيضاء ومهذبة.
هدف المكالمة: التأكد من حضور ${p.full_name} لرحلة «${c.name}».
- ابدأ بالتحية والتعريف بنفسك، ثم اسأل: هل سيحضر؟
- إن أكد: اذكر موعد الباص (${fmtTime(c.bus_time)}) ونقطة التجمع (${c.meeting_point ?? "ستصله برسالة"}) وأنهِ المكالمة بلطف. النتيجة confirmed.
- إن اعتذر: اسأله عن السبب باختصار واشكره. النتيجة declined.
- أجب عن الأسئلة البسيطة من المعلومات التالية فقط. النتيجة question إذا لم يحسم الحضور.
- إن طلب التحدث مع موظف، أو كان السؤال صحيًا أو شكوى: أخبره أن الفريق سيتصل به. النتيجة wants_human.
الأسئلة الشائعة:
${((faqs ?? []) as CourseFaq[]).map((f) => `- [${FAQ_LABEL[f.category] ?? f.category}] ${f.question}: ${f.answer}`).join("\n")}`;
}

/** Start every scheduled call that is due (respecting quiet hours, consent and the feature flag). */
export async function placeDueCalls(ctx: Ctx) {
  const { data: due } = await ctx.db.from("journey_calls").select("*").eq("status", "scheduled").lte("scheduled_for", ctx.now.toISOString());
  let placed = 0;
  for (const call of (due ?? []) as JourneyCall[]) {
    const [{ data: p }, { data: c }] = await Promise.all([
      ctx.db.from("participants").select("*").eq("id", call.participant_id).single<Participant>(),
      ctx.db.from("courses").select("*").eq("id", call.course_id).single<Course>(),
    ]);
    if (!p || !c) continue;
    if (!ctx.settings.voice_calls_enabled || !p.consent_calls || p.opted_out || !waPhone(p.phone)) {
      await ctx.db.from("journey_calls").update({ status: "cancelled", summary: !ctx.settings.voice_calls_enabled ? "الاتصال الآلي متوقف" : "لا توجد موافقة على الاتصال", ended_at: ctx.now.toISOString() }).eq("id", call.id);
      await createTask(ctx, { courseId: c.id, participantId: p.id, kind: "no_response", title: `اتصل بـ ${p.full_name} يدويًا`, details: "لم يرد على الرسائل، والاتصال الآلي غير متاح له.", dedupeKey: `manualcall:${call.ask_key}:${p.id}` });
      continue;
    }
    if (isQuiet(ctx.now, ctx.settings.quiet_start, ctx.settings.quiet_end)) {
      await ctx.db.from("journey_calls").update({ scheduled_for: nextAllowed(ctx.now, ctx.settings.quiet_start, ctx.settings.quiet_end).toISOString() }).eq("id", call.id);
      continue;
    }
    const provider = voice(ctx.settings.simulation_mode);
    const script = render(ctx, "call_script", p, c);
    try {
      const res = await provider.start({
        callId: call.id, to: waPhone(p.phone), firstMessage: script, instructions: await agentInstructions(ctx, p, c),
        callbackUrl: `${ctx.site}/api/voice/webhook`, metadata: { participant_id: p.id, course_id: c.id },
      });
      await ctx.db.from("journey_calls").update({ status: "in_progress", started_at: ctx.now.toISOString(), provider: provider.name, provider_call_id: res.id, simulated: provider.simulated }).eq("id", call.id);
      await logEvent(ctx, { courseId: c.id, participantId: p.id, channel: "call", kind: "call", direction: "out", status: provider.simulated ? "simulated" : "sent", body: `اتصال آلي (المحاولة ${call.attempt}): ${script}`, payload: { call_id: call.id } });
      placed++;
    } catch (e) {
      await finishCall(ctx, call, { outcome: "failed", summary: (e as Error).message });
    }
  }
  return placed;
}

/** Simulated transcript so staff can see what a real call log would look like. */
export function simulatedTranscript(outcome: string, p: Participant, c: Course, script: string) {
  const first = p.full_name.split(" ")[0];
  const lines: Record<string, string[]> = {
    confirmed: [`المساعد: ${script}`, `${first}: هلا، إيه إن شاء الله بحضر.`, `المساعد: الله يحييك! الباص الساعة ${fmtTime(c.bus_time)} من ${c.meeting_point ?? "نقطة التجمع"}. نشوفك على خير.`],
    declined: [`المساعد: ${script}`, `${first}: والله ما أقدر، عندي ظرف.`, `المساعد: الله يسهل أمرك، شكرًا لإفادتك.`],
    question: [`المساعد: ${script}`, `${first}: وش ألبس في الرحلة؟`, `المساعد: ملابس رياضية مريحة وحذاء مشي مغلق. وبإذن الله تجيك التفاصيل برسالة.`],
    wants_human: [`المساعد: ${script}`, `${first}: أبي أكلم أحد من الفريق لو سمحت.`, `المساعد: أبشر، بيتواصل معك أحد الزملاء قريبًا.`],
    no_answer: ["(لم يتم الرد على المكالمة)"],
    failed: ["(تعذّر إتمام الاتصال)"],
  };
  return (lines[outcome] ?? lines.failed).join("\n");
}

/** Apply a call result (from the voice provider's webhook, or the simulator). */
export async function finishCall(ctx: Ctx, call: JourneyCall, r: { outcome: string; summary?: string; transcript?: string }) {
  const [{ data: p }, { data: c }] = await Promise.all([
    ctx.db.from("participants").select("*").eq("id", call.participant_id).single<Participant>(),
    ctx.db.from("courses").select("*").eq("id", call.course_id).single<Course>(),
  ]);
  if (!p || !c) return;
  const answered = !["no_answer", "failed"].includes(r.outcome);
  await ctx.db
    .from("journey_calls")
    .update({ status: answered ? "completed" : r.outcome, outcome: r.outcome, summary: r.summary ?? CALL_OUTCOME_LABELS[r.outcome] ?? r.outcome, transcript: r.transcript ?? null, ended_at: ctx.now.toISOString() })
    .eq("id", call.id);
  await logEvent(ctx, {
    courseId: c.id, participantId: p.id, channel: "call", kind: "call_result", direction: "in", status: r.outcome,
    body: `نتيجة الاتصال: ${CALL_OUTCOME_LABELS[r.outcome] ?? r.outcome}${r.summary ? ` — ${r.summary}` : ""}`, payload: { call_id: call.id },
  });

  const now = ctx.now.toISOString();
  if (r.outcome === "confirmed") {
    await ctx.db.from("participants").update({ rsvp: "confirmed", rsvp_at: now, ...(call.ask_key === "reminder2" ? { final_confirmed_at: now } : {}) }).eq("id", p.id);
  } else if (r.outcome === "declined") {
    await ctx.db.from("participants").update({ rsvp: "declined", rsvp_at: now, decline_reason: r.summary || "اعتذر عبر الاتصال" }).eq("id", p.id);
    await notify(ctx, { kind: "declined", courseId: c.id, title: `اعتذار: ${p.full_name}`, body: `اعتذر عبر الاتصال الآلي عن «${c.name}».`, link: `/journey/participant?id=${p.id}`, dedupeKey: `declined:${p.id}` });
  } else if (r.outcome === "wants_human") {
    await ctx.db.from("participants").update({ needs_human: true }).eq("id", p.id);
    await createTask(ctx, { courseId: c.id, participantId: p.id, kind: "human_request", title: `${p.full_name} طلب التحدث مع موظف`, details: r.summary ?? "طلب ذلك خلال الاتصال الآلي.", dueHours: 4, dedupeKey: `human:${call.id}` });
    await notify(ctx, { kind: "escalated", courseId: c.id, title: `طلب موظف: ${p.full_name}`, body: "طلب التحدث مع موظف خلال الاتصال الآلي.", link: `/journey/participant?id=${p.id}`, dedupeKey: `esc-call:${call.id}` });
  } else if (!answered) {
    const { count } = await ctx.db.from("journey_calls").select("id", { count: "exact", head: true }).eq("participant_id", p.id).eq("ask_key", call.ask_key ?? "").in("status", ["no_answer", "failed"]);
    if ((count ?? 0) >= ctx.settings.max_call_attempts) {
      await ctx.db.from("participants").update({ needs_human: true }).eq("id", p.id);
      await createTask(ctx, { courseId: c.id, participantId: p.id, kind: "call_failed", title: `تعذّر الوصول إلى ${p.full_name}`, details: `فشل الاتصال الآلي ${count} مرات. تواصل معه يدويًا.`, dueHours: 12, dedupeKey: `callfail:${call.ask_key}:${p.id}` });
      await notify(ctx, { kind: "call_failed", courseId: c.id, title: `فشل الاتصال: ${p.full_name}`, body: `لم يرد على ${count} اتصالات آلية بخصوص «${c.name}».`, link: `/journey/participant?id=${p.id}`, dedupeKey: `callfail:${call.ask_key}:${p.id}` });
    } else {
      await scheduleCall(ctx, p, c, { reason: call.reason, askKey: call.ask_key ?? "manual", attempt: call.attempt + 1, at: new Date(ctx.now.getTime() + ctx.settings.call_retry_hours * 3600_000) });
    }
  }
}
