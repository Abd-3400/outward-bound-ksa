import "server-only";
import type { BusAttendance, Course, JourneyCall, JourneyMessage, Participant } from "@/lib/types";
import { BUTTONS, addDaysISO, courseEndDate, departureAt, riyadhAt, riyadhParts, RSVP_LABELS } from "../shared";
import type { Ctx } from "./context";
import { sendWhatsApp, logEvent } from "./messaging";
import { placeDueCalls, scheduleCall } from "./calls";
import { createTask } from "./tasks";
import { notify } from "./notify";

const H = 3600_000;
type Msg = Pick<JourneyMessage, "participant_id" | "kind" | "direction" | "status" | "created_at" | "dedupe_key">;

/**
 * One pass of the journey: send whatever is due for every participant of the upcoming and
 * recent courses. Safe to run as often as you like (every message has a dedupe key).
 */
export async function tick(ctx: Ctx) {
  const stats: Record<string, number> = {};
  const bump = (k: string) => (stats[k] = (stats[k] ?? 0) + 1);
  const s = ctx.settings;
  const now = ctx.now;
  const today = riyadhParts(now).date;

  const { data: courses } = await ctx.db
    .from("courses")
    .select("*")
    .neq("status", "archived")
    .eq("journey_enabled", true)
    .gte("start_date", addDaysISO(today, -75))
    .lte("start_date", addDaysISO(today, 120));
  const cs = (courses ?? []) as Course[];
  if (!cs.length) return { ...stats, ...(await finish(ctx, stats)) };
  const ids = cs.map((c) => c.id);

  const [{ data: parts }, { data: msgs }, { data: calls }, { data: att }, { data: reps }, { data: fbs }, { data: asm }] = await Promise.all([
    ctx.db.from("participants").select("*").in("course_id", ids),
    ctx.db.from("journey_messages").select("participant_id,kind,direction,status,created_at,dedupe_key").in("course_id", ids),
    ctx.db.from("journey_calls").select("participant_id,ask_key,status").in("course_id", ids),
    ctx.db.from("bus_attendance").select("*").in("course_id", ids),
    ctx.db.from("reports").select("participant_id,status").in("course_id", ids).eq("status", "approved"),
    ctx.db.from("feedback_responses").select("participant_id").in("course_id", ids),
    ctx.db.from("participant_assessments").select("participant_id,phase").in("course_id", ids),
  ]);
  const byP = new Map<string, Msg[]>();
  for (const m of (msgs ?? []) as Msg[]) if (m.participant_id) (byP.get(m.participant_id) ?? byP.set(m.participant_id, []).get(m.participant_id)!).push(m);
  const callsOf = (pid: string) => ((calls ?? []) as Pick<JourneyCall, "participant_id" | "ask_key" | "status">[]).filter((x) => x.participant_id === pid);
  const attOf = new Map(((att ?? []) as BusAttendance[]).map((a) => [a.participant_id, a]));
  const approved = new Set((reps ?? []).map((r) => r.participant_id as string));
  const answered = new Set((fbs ?? []).map((r) => r.participant_id as string));
  const assessed = new Set((asm ?? []).map((r) => `${r.participant_id}:${r.phase}`));

  for (const c of cs) {
    const dep = departureAt(c);
    const end = courseEndDate(c);
    const r1Due = riyadhAt(addDaysISO(c.start_date, -s.reminder1_days), `${pad(s.send_hour)}:00`);
    const r2Due = riyadhAt(addDaysISO(c.start_date, -s.reminder2_days), `${pad(s.send_hour)}:00`);
    const fbDue = riyadhAt(addDaysISO(end, s.feedback_days_after), `${pad(s.send_hour)}:00`);
    const followDue = riyadhAt(addDaysISO(end, 30), `${pad(s.send_hour)}:00`);
    const campEnded = now >= riyadhAt(end, "12:00");
    const attendanceTaken = ((att ?? []) as BusAttendance[]).some((a) => a.course_id === c.id);

    for (const p of ((parts ?? []) as Participant[]).filter((x) => x.course_id === c.id)) {
      const ms = byP.get(p.id) ?? [];
      const sent = (k: string) => ms.find((m) => m.kind === k && m.direction === "out" && m.status !== "failed");
      const inboundAfter = (t: string) => ms.some((m) => m.direction === "in" && m.created_at > t);
      const attendance = attOf.get(p.id);
      const declined = p.rsvp === "declined";
      // Who is at camp: the bus list once it is taken, otherwise those who confirmed.
      const atCamp = attendanceTaken ? attendance?.status === "present" : p.rsvp === "confirmed";
      const send = async (kind: string, extra: Partial<Parameters<typeof sendWhatsApp>[1]> = {}) => {
        const r = await sendWhatsApp(ctx, { participant: p, course: c, kind, automated: true, dedupeKey: `${kind}:${p.id}`, ...extra });
        if (r.status === "sent" || r.status === "simulated") bump(kind);
        else if (r.status === "failed") bump("failed");
        return r;
      };

      // Before departure: no consent or no phone → a person has to reach them.
      if (now < dep && !declined) {
        if (!p.consent_whatsapp)
          await createTask(ctx, { courseId: c.id, participantId: p.id, kind: "no_consent", title: `${p.full_name}: لا توجد موافقة على رسائل واتساب`, details: "لن تُرسل له رسائل تلقائية. تواصل معه يدويًا أو حدّث الموافقة.", dedupeKey: `noconsent:${p.id}` });
        else if (!p.phone)
          await createTask(ctx, { courseId: c.id, participantId: p.id, kind: "manual", title: `${p.full_name}: لا يوجد رقم جوال`, details: "أضف رقم الجوال ليصله التواصل التلقائي.", dedupeKey: `nophone:${p.id}` });
      }

      // 2 — invitation
      if (now < dep && !declined && !sent("invitation")) await send("invitation", { buttons: BUTTONS.rsvp });
      const inv = sent("invitation");

      // 3/6 — no response to the invitation → mark "no response" and fall back to a call
      if (inv && p.rsvp === "pending" && !inboundAfter(inv.created_at) && now < dep) {
        const gap = dep.getTime() - new Date(inv.created_at).getTime();
        const delay = Math.min(s.fallback_hours * H, Math.max(2 * H, gap / 2));
        if (now.getTime() - new Date(inv.created_at).getTime() >= delay) {
          await ctx.db.from("participants").update({ rsvp: "no_response" }).eq("id", p.id);
          p.rsvp = "no_response";
          await logEvent(ctx, { courseId: c.id, participantId: p.id, channel: "system", kind: "no_response", body: `لم يرد على الدعوة خلال ${Math.round(delay / H)} ساعة.`, dedupeKey: `noresp-log:${p.id}` });
          bump("no_response");
        }
      }
      if (inv && p.rsvp === "no_response" && !inboundAfter(inv.created_at) && now < dep) await fallback(ctx, p, c, "invitation", callsOf(p.id), bump);

      // 4 — first reminder (logistics, packing list, rules)
      if (!declined && now >= r1Due && now < r2Due && now < dep && !sent("reminder1")) await send("reminder1");
      // 4b — self-assessment before the course (to measure the change afterwards)
      if (!declined && now >= r1Due && now < dep && !assessed.has(`${p.id}:pre`) && !sent("pre_assessment")) await send("pre_assessment");

      // 5 — second reminder with the final confirmation button
      if (!declined && now >= r2Due && now < dep && !sent("reminder2")) await send("reminder2", { buttons: BUTTONS.final });
      const r2 = sent("reminder2");
      if (r2 && !declined && p.rsvp !== "confirmed" && !inboundAfter(r2.created_at) && now < dep) {
        const delay = Math.min(s.fallback_hours * H, Math.max(2 * H, (dep.getTime() - new Date(r2.created_at).getTime()) / 2));
        if (now.getTime() - new Date(r2.created_at).getTime() >= delay) await fallback(ctx, p, c, "reminder2", callsOf(p.id), bump);
      }

      // Still unconfirmed 24 hours before departure → tell the coordinator
      if (now >= new Date(dep.getTime() - 24 * H) && now < dep && (p.rsvp === "pending" || p.rsvp === "no_response")) {
        const n = await notify(ctx, { kind: "no_response_24h", courseId: c.id, title: `لم يؤكد بعد: ${p.full_name}`, body: `الانطلاق خلال أقل من 24 ساعة (${RSVP_LABELS[p.rsvp]}).`, link: `/journey/participant?id=${p.id}`, dedupeKey: `noresp24:${p.id}` });
        if (n) bump("no_response_24h");
      }

      // 7 — departure day: no-show on the bus
      if (attendance?.status === "absent") {
        const n = await notify(ctx, { kind: "no_show", courseId: c.id, title: `غياب: ${p.full_name}`, body: `سُجّل غائبًا في باص «${c.name}».`, link: `/journey/participant?id=${p.id}`, dedupeKey: `noshow:${p.id}` });
        if (n) {
          bump("no_show");
          await logEvent(ctx, { courseId: c.id, participantId: p.id, channel: "system", kind: "no_show", body: "سُجّل غائبًا في الباص يوم الانطلاق.", dedupeKey: `noshow-log:${p.id}` });
          await createTask(ctx, { courseId: c.id, participantId: p.id, kind: "no_show", title: `تحقق من غياب ${p.full_name}`, details: "لم يحضر إلى الباص يوم الانطلاق.", dueHours: 2, dedupeKey: `noshow:${p.id}` });
        }
      }

      // 8 — during camp: nothing to the participant; optional daily note to the family
      const inCamp = riyadhParts(now).date >= c.start_date && riyadhParts(now).date <= end && now >= dep;
      if (inCamp && c.family_updates && p.consent_family && p.guardian_phone && atCamp && riyadhParts(now).h >= s.family_update_hour) {
        const day = riyadhParts(now).date;
        const r = await sendWhatsApp(ctx, { participant: p, course: c, kind: "family_update", automated: true, toGuardian: true, dedupeKey: `family:${p.id}:${day}` });
        if (r.status === "sent" || r.status === "simulated") bump("family_update");
      }

      // 9 — report approved → send the report link (once the camp has ended)
      if (approved.has(p.id) && campEnded && now < followDue && !sent("report_link")) {
        const r = await send("report_link");
        if (r.status === "sent" || r.status === "simulated") await ctx.db.from("reports").update({ sent_at: now.toISOString() }).eq("participant_id", p.id);
      }

      // 10 — feedback survey two days after the camp
      if (now >= fbDue && now < new Date(fbDue.getTime() + 14 * 24 * H) && atCamp && !answered.has(p.id) && !sent("feedback")) await send("feedback");

      // 11 — a month later: has the change lasted?
      if (now >= followDue && now < new Date(followDue.getTime() + 14 * 24 * H) && atCamp && !assessed.has(`${p.id}:followup`) && !sent("followup")) await send("followup");
    }
  }
  return { ...stats, ...(await finish(ctx, stats)) };
}

async function fallback(ctx: Ctx, p: Participant, c: Course, askKey: string, calls: Pick<JourneyCall, "ask_key" | "status">[], bump: (k: string) => void) {
  if (calls.some((x) => x.ask_key === askKey)) return; // already called (or calling) about this
  if (ctx.settings.voice_calls_enabled && p.consent_calls && p.phone) {
    if (await scheduleCall(ctx, p, c, { reason: askKey === "invitation" ? "no_response_invitation" : "no_response_reminder", askKey })) bump("call_scheduled");
  } else {
    const id = await createTask(ctx, {
      courseId: c.id, participantId: p.id, kind: "no_response", title: `لم يرد ${p.full_name} على ${askKey === "invitation" ? "الدعوة" : "التذكير"}`,
      details: ctx.settings.voice_calls_enabled ? "لا توجد موافقة على الاتصال الآلي. تواصل معه يدويًا." : "الاتصال الآلي متوقف. تواصل معه يدويًا.", dedupeKey: `noresp:${askKey}:${p.id}`,
    });
    if (id) bump("task_no_response");
  }
}

/** Calls that are due, then the 8 AM daily summary. */
async function finish(ctx: Ctx, stats: Record<string, number>) {
  const out: Record<string, number> = {};
  const placed = await placeDueCalls(ctx);
  if (placed) out.calls_placed = placed;
  const rp = riyadhParts(ctx.now);
  if (rp.h >= ctx.settings.daily_summary_hour && ctx.settings.last_daily_summary !== rp.date) {
    const { error } = await ctx.db.from("journey_settings").update({ last_daily_summary: rp.date }).eq("id", 1).or(`last_daily_summary.is.null,last_daily_summary.neq.${rp.date}`);
    if (!error) {
      const body = await dailySummary(ctx);
      const { data: coords } = await ctx.db.from("profiles").select("id").in("role", ["coordinator"]).eq("active", true);
      const users = (coords ?? []).map((x) => x.id as string);
      const { data: admins } = users.length ? { data: [] } : await ctx.db.from("profiles").select("id").eq("role", "admin").eq("active", true);
      const n = await notify(ctx, { kind: "daily_summary", title: `الملخص اليومي — ${rp.date}`, body, link: "/journey", userIds: users.length ? users : (admins ?? []).map((x) => x.id as string), dedupeKey: `summary:${rp.date}` });
      if (n) out.daily_summary = 1;
    }
  }
  void stats;
  return out;
}

async function dailySummary(ctx: Ctx) {
  const today = riyadhParts(ctx.now).date;
  const { data: cs } = await ctx.db.from("courses").select("id,name,start_date").neq("status", "archived").gte("start_date", today).lte("start_date", addDaysISO(today, 14)).order("start_date");
  const lines: string[] = [];
  for (const c of (cs ?? []) as Pick<Course, "id" | "name" | "start_date">[]) {
    const { data: ps } = await ctx.db.from("participants").select("rsvp,needs_human").eq("course_id", c.id);
    const n = (k: string) => (ps ?? []).filter((x) => x.rsvp === k).length;
    lines.push(`• ${c.name} (${c.start_date}): مؤكد ${n("confirmed")}، معتذر ${n("declined")}، لم يرد ${n("no_response") + n("pending")}، يحتاج متابعة ${(ps ?? []).filter((x) => x.needs_human).length}`);
  }
  const { count } = await ctx.db.from("staff_tasks").select("id", { count: "exact", head: true }).neq("status", "done");
  return `${lines.length ? `الدورات خلال 14 يومًا:\n${lines.join("\n")}` : "لا توجد دورات خلال 14 يومًا."}\nالمهام المفتوحة: ${count ?? 0}`;
}

const pad = (n: number) => String(n).padStart(2, "0");
