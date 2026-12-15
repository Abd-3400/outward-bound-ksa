import "server-only";
/**
 * Messages to collaborating instructors, the same way participants are messaged:
 * an invitation when a course needs them (with a link to answer), a thank-you when the crew is complete,
 * and after confirmation: confirmation, missing file, a reminder 3 days and 1 day before, and thanks after.
 * Every message is written once (unique key) to instructor_messages; simulation mode only logs.
 */
import { waPhone } from "@/lib/format";
import { isQuiet } from "../shared";
import { whatsapp } from "./providers";
import type { Ctx } from "./context";

const ROLE: Record<string, string> = { lead: "مدرب رئيسي", assistant: "مدرب مساعد", safety: "مسؤول سلامة", specialist: "مدرب متخصص" };
const day = (d: Date) => new Date(d.getTime() + 3 * 3600_000).toISOString().slice(0, 10);
const addDays = (d: string, n: number) => { const x = new Date(d + "T00:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const ar = (d: string) => new Date(d + "T00:00:00").toLocaleDateString("ar-SA-u-ca-gregory-nu-latn", { weekday: "long", day: "numeric", month: "long" });

type Course = { id: string; name: string; start_date: string; days: number; sites: { name: string } | null };

async function send(ctx: Ctx, m: { instructorId: string; courseId: string | null; kind: string; phone: string | null; body: string; key: string }) {
  const to = waPhone(m.phone);
  if (!to) return "no_phone";
  const { data: row, error } = await ctx.db.from("instructor_messages")
    .insert({ instructor_id: m.instructorId, course_id: m.courseId, kind: m.kind, body: m.body, recipient: to, dedupe_key: m.key, created_at: new Date().toISOString() })
    .select("id").single();
  if (error) { if (error.code === "23505") return "duplicate"; throw new Error(error.message); }
  const provider = whatsapp(ctx.settings.simulation_mode);
  try {
    await provider.send({ to, body: m.body });
    await ctx.db.from("instructor_messages").update({ status: provider.simulated ? "simulated" : "sent" }).eq("id", row.id);
    return "sent";
  } catch (e) {
    await ctx.db.from("instructor_messages").update({ status: "failed", error: (e as Error).message }).eq("id", row.id);
    return "failed";
  }
}

export async function instructorMessages(ctx: Ctx) {
  if (isQuiet(ctx.now, ctx.settings.quiet_start, ctx.settings.quiet_end)) return { quiet: true };
  const today = day(ctx.now);
  const stats = { invites: 0, thanks: 0, journey: 0 };

  // 1. invitations not sent yet, and thank-you notes to those not chosen
  const { data: inv } = await ctx.db.from("call_invites")
    .select("id,token,status,sent_at,thanked_at,instructor_id,instructors(full_name,phone),instructor_calls(role,note,course_id,courses(id,name,start_date,days,sites:location_id(name)))")
    .or("and(status.eq.pending,sent_at.is.null),and(status.eq.not_selected,thanked_at.is.null,sent_at.not.is.null)").limit(200);
  for (const v of (inv ?? []) as unknown as {
    id: string; token: string; status: string; instructor_id: string; instructors: { full_name: string; phone: string | null };
    instructor_calls: { role: string; note: string | null; course_id: string; courses: Course };
  }[]) {
    const c = v.instructor_calls.courses; const first = v.instructors.full_name.split(" ")[0];
    if (v.status === "pending") {
      const body = `مرحبًا ${first}،\nلدينا كورس «${c.name}» يبدأ ${ar(c.start_date)} لمدة ${c.days} أيام${c.sites ? ` في ${c.sites.name}` : ""}، ونحتاج ${ROLE[v.instructor_calls.role] ?? "مدربًا"}.${v.instructor_calls.note ? `\n${v.instructor_calls.note}` : ""}\nهل أنت متاح؟ ردّك من هنا:\n${ctx.site}/i/${v.token}`;
      const r = await send(ctx, { instructorId: v.instructor_id, courseId: c.id, kind: "call_invite", phone: v.instructors.phone, body, key: `invite:${v.id}` });
      await ctx.db.from("call_invites").update({ sent_at: new Date().toISOString() }).eq("id", v.id);
      if (r === "sent") stats.invites++;
    } else {
      const body = `شكرًا ${first} على تجاوبك. اكتمل فريق كورس «${c.name}» هذه المرة، وسنتواصل معك في الكورس القادم.`;
      const r = await send(ctx, { instructorId: v.instructor_id, courseId: c.id, kind: "call_thanks", phone: v.instructors.phone, body, key: `thanks:${v.id}` });
      await ctx.db.from("call_invites").update({ thanked_at: new Date().toISOString() }).eq("id", v.id);
      if (r === "sent") stats.thanks++;
    }
  }

  // 2. the journey of confirmed collaborators
  const { data: rows } = await ctx.db.from("course_instructors")
    .select("id,assigned_role,instructor_id,instructors!inner(full_name,phone,employment_type,first_aid_expiry),courses!inner(id,name,start_date,days,deleted_at,lifecycle_status,sites:location_id(name))")
    .eq("assignment_status", "confirmed").eq("instructors.employment_type", "collaborator")
    .gte("courses.start_date", addDays(today, -30)).lte("courses.start_date", addDays(today, 30)).limit(500);
  for (const r of (rows ?? []) as unknown as {
    id: string; assigned_role: string; instructor_id: string;
    instructors: { full_name: string; phone: string | null; first_aid_expiry: string | null };
    courses: Course & { deleted_at: string | null; lifecycle_status: string };
  }[]) {
    const c = r.courses;
    if (c.deleted_at || ["cancelled", "no_go"].includes(c.lifecycle_status)) continue;
    const end = addDays(c.start_date, c.days - 1);
    const first = r.instructors.full_name.split(" ")[0];
    const where = c.sites ? ` في ${c.sites.name}` : "";
    const msgs: { kind: string; body: string }[] = [];
    if (today < c.start_date) {
      msgs.push({ kind: "confirmed", body: `تم تأكيدك ${ROLE[r.assigned_role] ?? "مدربًا"} في كورس «${c.name}» يوم ${ar(c.start_date)}${where}. سيصلك موعد الإحاطة وتفاصيل التجمع قبل الكورس.` });
      if (!r.instructors.first_aid_expiry || r.instructors.first_aid_expiry < end)
        msgs.push({ kind: "missing_file", body: `${first}، نحتاج نسخة سارية من شهادة الإسعافات الأولية قبل الكورس. أرسلها ردًا على هذه الرسالة من فضلك.` });
      const left = Math.round((Date.parse(c.start_date) - Date.parse(today)) / 86400000);
      if (left <= 3 && left > 1) msgs.push({ kind: "remind3", body: `تذكير: كورس «${c.name}» بعد ${left} أيام${where}. راجع التجهيزات الشخصية وموعد الإحاطة.` });
      if (left === 1) msgs.push({ kind: "remind1", body: `غدًا كورس «${c.name}»${where}. نراك في موعد التجمع، وبالتوفيق.` });
    } else if (today > end && today <= addDays(end, 3)) {
      msgs.push({ kind: "thanks", body: `شكرًا ${first} على مشاركتك في كورس «${c.name}». جهدك فرق مع المشاركين، ونتطلع للعمل معك مجددًا.` });
    }
    for (const m of msgs) {
      const res = await send(ctx, { instructorId: r.instructor_id, courseId: c.id, kind: m.kind, phone: r.instructors.phone, body: m.body, key: `ci:${r.id}:${m.kind}` });
      if (res === "sent") stats.journey++;
    }
  }
  return stats;
}
