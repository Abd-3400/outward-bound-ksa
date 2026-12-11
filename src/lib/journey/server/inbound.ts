import "server-only";
import type { Course, Participant } from "@/lib/types";
import { DECLINE_REASONS, FAQ_LABEL } from "../shared";
import type { Ctx } from "./context";
import { logEvent, sendWhatsApp } from "./messaging";
import { answer } from "./assistant";
import { cancelOpenCalls } from "./calls";
import { createTask } from "./tasks";
import { notify } from "./notify";

export interface Inbound { type: "button" | "text"; id?: string; text: string; providerId?: string }

const STOP = /^\s*(إيقاف|ايقاف|توقف|stop|unsubscribe)\s*[.!]?\s*$/i;
const START = /^\s*(تفعيل|start)\s*$/i;

/** Handle a WhatsApp message from a participant (real webhook or the simulator). */
export async function handleInbound(ctx: Ctx, p: Participant, c: Course, m: Inbound) {
  const now = ctx.now.toISOString();
  const { data: inRow } = await ctx.db
    .from("journey_messages")
    .insert({
      course_id: c.id, participant_id: p.id, direction: "in", channel: "whatsapp", kind: m.type === "button" ? "inbound_button" : "inbound_text",
      body: m.text, payload: m.id ? { button: m.id } : null, status: "received", provider_id: m.providerId ?? null, created_at: now,
    })
    .select("id")
    .single();
  // Any reply means the automated fallback call is no longer needed.
  await cancelOpenCalls(ctx, p.id, "رد المشارك على واتساب");
  const reply = (kind: string, extra: Partial<Parameters<typeof sendWhatsApp>[1]> = {}) =>
    sendWhatsApp(ctx, { participant: p, course: c, kind, automated: false, ...extra });

  // ---- opt-out / opt-in
  if (m.type === "text" && STOP.test(m.text)) {
    await ctx.db.from("participants").update({ opted_out: true, opted_out_at: now }).eq("id", p.id);
    await reply("opt_out_ack");
    await logEvent(ctx, { courseId: c.id, participantId: p.id, channel: "system", kind: "opt_out", body: "أوقف المشارك الرسائل التلقائية (إيقاف)." });
    return { action: "opted_out" };
  }
  if (m.type === "text" && START.test(m.text) && p.opted_out) {
    await ctx.db.from("participants").update({ opted_out: false, opted_out_at: null }).eq("id", p.id);
    await logEvent(ctx, { courseId: c.id, participantId: p.id, channel: "system", kind: "opt_in", body: "أعاد المشارك تفعيل الرسائل." });
    return { action: "opted_in" };
  }
  if (p.opted_out) {
    // No automated replies after opt-out; a person follows up.
    await createTask(ctx, { courseId: c.id, participantId: p.id, kind: "escalation", title: `رسالة من ${p.full_name} (أوقف الرسائل)`, details: m.text, dedupeKey: `optout-msg:${inRow?.id}` });
    return { action: "escalated_opted_out" };
  }

  // ---- buttons
  const btn = m.type === "button" ? m.id : undefined;
  if (btn === "rsvp_yes" || btn === "final_confirm") {
    await ctx.db.from("participants").update({ rsvp: "confirmed", rsvp_at: now, ...(btn === "final_confirm" ? { final_confirmed_at: now } : {}) }).eq("id", p.id);
    await reply(btn === "final_confirm" ? "final_confirm_ack" : "confirm_ack");
    return { action: "confirmed" };
  }
  if (btn === "rsvp_no") {
    await declined(ctx, p, c, null);
    await reply("decline_ask", { list: { button: "اختر السبب", rows: DECLINE_REASONS } });
    return { action: "declined" };
  }
  const reason = DECLINE_REASONS.find((r) => r.id === btn);
  if (reason) {
    await ctx.db.from("participants").update({ decline_reason: reason.title, ...(p.rsvp !== "declined" ? { rsvp: "declined", rsvp_at: now } : {}) }).eq("id", p.id);
    await reply("decline_thanks");
    return { action: "decline_reason", reason: reason.title };
  }
  if (btn === "rsvp_question") {
    await reply("question_prompt");
    return { action: "question_prompt" };
  }

  // ---- free text → AI assistant with the course FAQ
  const { data: hist } = await ctx.db.from("journey_messages").select("direction,body").eq("participant_id", p.id).eq("channel", "whatsapp").order("created_at", { ascending: true }).limit(20);
  const a = await answer(ctx, p, c, m.text, hist ?? []);
  const escalate = a.sensitive || !a.confident || a.intent === "human";
  if (inRow) await ctx.db.from("journey_messages").update({ ai: { category: a.category, summary: a.summary, intent: a.intent, sensitive: a.sensitive, confident: a.confident, escalated: escalate } }).eq("id", inRow.id);

  if (a.intent === "confirm" && p.rsvp !== "confirmed") await ctx.db.from("participants").update({ rsvp: "confirmed", rsvp_at: now }).eq("id", p.id);
  if (a.intent === "decline" && p.rsvp !== "declined") await declined(ctx, p, c, null);

  if (escalate) {
    await ctx.db.from("participants").update({ needs_human: true }).eq("id", p.id);
    await reply("escalation", { kind: "escalation", template: "escalation", ai: { escalated: true, category: a.category } });
    const topic = FAQ_LABEL[a.category] ?? "استفسار";
    await createTask(ctx, {
      courseId: c.id, participantId: p.id, kind: "escalation", title: `${topic}: ${p.full_name}`,
      details: `سؤال المشارك: «${m.text}»${a.sensitive ? "\n(موضوع حساس — يحتاج موظفًا)" : "\n(لم يجد المساعد إجابة مؤكدة)"}`, dueHours: a.sensitive ? 4 : 12,
      dedupeKey: `esc:${inRow?.id}`,
    });
    await notify(ctx, { kind: "escalated", courseId: c.id, title: `سؤال يحتاج موظفًا: ${p.full_name}`, body: m.text.slice(0, 160), link: `/journey/participant?id=${p.id}`, dedupeKey: `esc:${inRow?.id}` });
    return { action: "escalated", category: a.category };
  }
  await reply("assistant_reply", { body: a.reply, ai: { category: a.category, confident: true } });
  return { action: "answered", category: a.category };
}

async function declined(ctx: Ctx, p: Participant, c: Course, reason: string | null) {
  await ctx.db.from("participants").update({ rsvp: "declined", rsvp_at: ctx.now.toISOString(), ...(reason ? { decline_reason: reason } : {}) }).eq("id", p.id);
  await notify(ctx, { kind: "declined", courseId: c.id, title: `اعتذار: ${p.full_name}`, body: `اعتذر عن «${c.name}».`, link: `/journey/participant?id=${p.id}`, dedupeKey: `declined:${p.id}` });
}
