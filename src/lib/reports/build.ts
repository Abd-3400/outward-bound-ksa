import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { BusAttendance, Course, DailyEvaluation, FeedbackResponse, FirstImpression, Item, JourneyCall, JourneyMessage, OrderLine, Participant, Profile, StaffTask } from "@/lib/types";
import { CATEGORY_LABELS, CRITERIA, STATUS_LABELS } from "@/lib/constants";
import { CALL_OUTCOME_LABELS, CHANNEL_LABELS, FAQ_LABEL, FEEDBACK_QUESTIONS, FEEDBACK_SHORT, MESSAGE_KIND_LABELS, RSVP_LABELS, fmtRiyadh, riyadhParts } from "@/lib/journey/shared";
import type { Cell, Filters, ReportDoc, Section } from "./doc";
import { REPORTS } from "./doc";

const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "—");
const pctNum = (a: number, b: number) => (b ? Math.round((a / b) * 1000) / 10 : 0);
const avg = (xs: number[]) => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : 0);
const r1 = (n: number) => Math.round(n * 10) / 10;
const hoursLabel = (h: number) => (h < 1 ? `${Math.max(1, Math.round(h * 60))} دقيقة` : h < 3 ? `${r1(h)} ساعة` : h <= 10 ? `${Math.round(h)} ساعات` : `${Math.round(h)} ساعة`);
const d = (s: string | null | undefined) => (s ? fmtRiyadh(s) : "—");
const day = (s: string) => fmtRiyadh(`${s}T09:00:00Z`, false);
const STATUS_TXT: Record<string, string> = { simulated: "محاكاة", sent: "أُرسلت", delivered: "وصلت", read: "قُرئت", failed: "فشل", received: "مستلمة", logged: "مسجّل", queued: "بالانتظار" };

async function all<T>(q: PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  return (data ?? []) as T[];
}

interface Base { courses: Course[]; parts: Participant[]; profiles: Profile[]; filters: string[] }

async function base(db: SupabaseClient, f: Filters): Promise<Base> {
  let q = db.from("courses").select("*").order("start_date");
  if (f.from) q = q.gte("start_date", f.from);
  if (f.to) q = q.lte("start_date", f.to);
  if (f.course) q = q.eq("id", f.course);
  if (f.trainer) q = q.eq("trainer_id", f.trainer);
  const courses = await all<Course>(q);
  const profiles = await all<Profile>(db.from("profiles").select("*"));
  let parts: Participant[] = [];
  if (courses.length) {
    let pq = db.from("participants").select("*").in("course_id", courses.map((c) => c.id)).order("team").order("full_name");
    if (f.team) pq = pq.eq("team", f.team);
    parts = await all<Participant>(pq);
  }
  const filters: string[] = [];
  if (f.from || f.to) filters.push(`الفترة: ${f.from ? day(f.from) : "البداية"} — ${f.to ? day(f.to) : "اليوم"}`);
  if (f.course) filters.push(`الدورة: ${courses[0]?.name ?? "—"}`);
  if (f.trainer) filters.push(`المدرب: ${profiles.find((p) => p.id === f.trainer)?.full_name ?? "—"}`);
  if (f.team) filters.push(`الفريق: ${f.team}`);
  if (!filters.length) filters.push("كل الدورات");
  return { courses, parts, profiles, filters };
}

function doc(key: string, b: Base, sections: Section[], subtitle?: string): ReportDoc {
  const title = REPORTS.find((r) => r.key === key)?.title ?? key;
  const singleCourse = b.courses.length === 1 ? b.courses[0] : null;
  return {
    key, title,
    subtitle: subtitle ?? (singleCourse ? `${singleCourse.name}${singleCourse.group_number ? ` · ${singleCourse.group_number}` : ""} · ${day(singleCourse.start_date)} · ${singleCourse.days} أيام` : `${b.courses.length} دورات`),
    filters: b.filters, generatedAt: new Date(), sections,
  };
}

// ======================================================================= 1. Journey
export async function journeyReport(db: SupabaseClient, f: Filters): Promise<ReportDoc> {
  const b = await base(db, f);
  const ids = b.courses.map((c) => c.id);
  const pids = new Set(b.parts.map((p) => p.id));
  const [msgs, calls, att, reps, fbs] = ids.length
    ? await Promise.all([
        all<JourneyMessage>(db.from("journey_messages").select("participant_id,kind,direction,channel,status,created_at").in("course_id", ids)),
        all<JourneyCall>(db.from("journey_calls").select("*").in("course_id", ids)),
        all<BusAttendance>(db.from("bus_attendance").select("*").in("course_id", ids)),
        all<{ participant_id: string; status: string; sent_at: string | null }>(db.from("reports").select("participant_id,status,sent_at").in("course_id", ids)),
        all<{ participant_id: string }>(db.from("feedback_responses").select("participant_id").in("course_id", ids)),
      ])
    : [[], [], [], [], []];
  const P = b.parts;
  const mOf = (pid: string) => msgs.filter((m) => m.participant_id === pid);
  const out = (pid: string, k: string) => mOf(pid).find((m) => m.direction === "out" && m.kind === k && m.status !== "failed");
  const responseHours = (p: Participant) => {
    const inv = out(p.id, "invitation");
    if (!inv) return null;
    const firstIn = mOf(p.id).filter((m) => m.direction === "in" && m.channel === "whatsapp" && m.created_at > inv.created_at).sort((a, b2) => a.created_at.localeCompare(b2.created_at))[0];
    const t = firstIn?.created_at ?? (p.rsvp_at && (p.rsvp === "confirmed" || p.rsvp === "declined") && p.rsvp_at > inv.created_at ? p.rsvp_at : null);
    return t ? (new Date(t).getTime() - new Date(inv.created_at).getTime()) / 3600_000 : null;
  };
  const rsvpCount = (k: string) => P.filter((p) => p.rsvp === k).length;
  const present = att.filter((a) => a.status === "present" && pids.has(a.participant_id)).length;
  const absent = att.filter((a) => a.status === "absent" && pids.has(a.participant_id)).length;
  const myCalls = calls.filter((c) => pids.has(c.participant_id));
  const placed = myCalls.filter((c) => c.status !== "scheduled" && c.status !== "cancelled");
  const rts = P.map(responseHours).filter((x): x is number => x !== null);
  const reasons = new Map<string, number>();
  P.filter((p) => p.rsvp === "declined").forEach((p) => reasons.set(p.decline_reason || "لم يُذكر", (reasons.get(p.decline_reason || "لم يُذكر") ?? 0) + 1));
  const outcomes = new Map<string, number>();
  placed.forEach((c) => outcomes.set(c.outcome ?? c.status, (outcomes.get(c.outcome ?? c.status) ?? 0) + 1));
  const courseName = new Map(b.courses.map((c) => [c.id, c.name]));

  const sections: Section[] = [
    {
      kind: "kpis", title: "المؤشرات",
      items: [
        { label: "المشاركون", value: String(P.length) },
        { label: "نسبة التأكيد", value: pct(rsvpCount("confirmed"), P.length), hint: `${rsvpCount("confirmed")} مؤكد` },
        { label: "المعتذرون", value: String(rsvpCount("declined")) },
        { label: "لم يرد", value: String(rsvpCount("no_response") + rsvpCount("pending")) },
        { label: "متوسط زمن الرد", value: rts.length ? hoursLabel(avg(rts)) : "—" },
        { label: "الاتصالات الآلية", value: String(placed.length), hint: `${myCalls.filter((c) => c.outcome === "confirmed").length} أكدوا عبر الاتصال` },
        { label: "نسبة الحضور", value: pct(present, present + absent), hint: `${present} حاضر` },
        { label: "نسبة الغياب", value: pct(absent, present + absent), hint: `${absent} غائب` },
      ],
    },
    {
      kind: "chart", title: "حالة التأكيد",
      chart: { type: "bar", labels: ["مؤكد", "معتذر", "لم يرد", "بانتظار الرد"], series: [{ name: "المشاركون", values: [rsvpCount("confirmed"), rsvpCount("declined"), rsvpCount("no_response"), rsvpCount("pending")] }] },
    },
    {
      kind: "table", title: "المشاركون ومراحل الرحلة", sheet: "المشاركون",
      columns: [
        { key: "name", label: "المشارك", width: 22 }, ...(b.courses.length > 1 ? [{ key: "course", label: "الدورة", width: 24 }] : []),
        { key: "team", label: "الفريق", num: true, width: 7 }, { key: "invited", label: "الدعوة", width: 16 }, { key: "rsvp", label: "الرد", width: 11 },
        { key: "reason", label: "سبب الاعتذار", width: 16 }, { key: "rt", label: "زمن الرد (ساعة)", num: true, width: 10 },
        { key: "r1", label: "التذكير 1", width: 9 }, { key: "r2", label: "التذكير 2", width: 9 }, { key: "calls", label: "الاتصالات", width: 16 },
        { key: "att", label: "الحضور", width: 9 }, { key: "report", label: "التقرير", width: 9 }, { key: "fb", label: "التقييم", width: 8 },
      ],
      rows: P.map((p) => {
        const pc = myCalls.filter((c) => c.participant_id === p.id).sort((a, b2) => b2.created_at.localeCompare(a.created_at));
        const a = att.find((x) => x.participant_id === p.id);
        const rep = reps.find((x) => x.participant_id === p.id);
        const rt = responseHours(p);
        return {
          name: p.full_name, course: courseName.get(p.course_id) ?? "", team: p.team, invited: d(out(p.id, "invitation")?.created_at),
          rsvp: RSVP_LABELS[p.rsvp ?? "pending"], reason: p.decline_reason ?? "", rt: rt === null ? null : r1(rt),
          r1: out(p.id, "reminder1") ? "أُرسل" : "—", r2: p.final_confirmed_at ? "أكّد الحضور" : out(p.id, "reminder2") ? "أُرسل" : "—",
          calls: pc.length ? `${pc.length} · ${CALL_OUTCOME_LABELS[pc[0].outcome ?? ""] ?? pc[0].status}` : "—",
          att: a ? (a.status === "present" ? "حاضر" : "غائب") : "—", report: rep?.sent_at ? "أُرسل" : rep?.status === "approved" ? "معتمد" : "—",
          fb: fbs.some((x) => x.participant_id === p.id) ? "قيّم" : "—",
        };
      }),
    },
    {
      kind: "table", title: "أسباب الاعتذار", sheet: "أسباب الاعتذار",
      columns: [{ key: "reason", label: "السبب", width: 30 }, { key: "n", label: "العدد", num: true, width: 10 }],
      rows: [...reasons].sort((a, b2) => b2[1] - a[1]).map(([reason, n]) => ({ reason, n })), empty: "لا توجد اعتذارات",
    },
    {
      kind: "table", title: "الاتصالات الآلية ونتائجها", sheet: "الاتصالات",
      columns: [{ key: "name", label: "المشارك", width: 22 }, { key: "attempt", label: "المحاولة", num: true, width: 8 }, { key: "time", label: "الوقت", width: 18 }, { key: "outcome", label: "النتيجة", width: 14 }, { key: "summary", label: "الملخص", width: 40 }],
      rows: placed.sort((a, b2) => a.created_at.localeCompare(b2.created_at)).map((c) => ({
        name: P.find((p) => p.id === c.participant_id)?.full_name ?? "", attempt: c.attempt, time: d(c.started_at ?? c.created_at),
        outcome: CALL_OUTCOME_LABELS[c.outcome ?? ""] ?? c.status, summary: c.summary ?? "",
      })),
      empty: "لم تُجرَ اتصالات",
    },
  ];
  if (outcomes.size) sections.splice(2, 0, { kind: "chart", title: "نتائج الاتصالات", chart: { type: "bar", labels: [...outcomes.keys()].map((k) => CALL_OUTCOME_LABELS[k] ?? k), series: [{ name: "الاتصالات", values: [...outcomes.values()], color: "#3E7E2C" }] } });
  return doc("journey", b, sections);
}

// ======================================================================= 2. Attendance
export async function attendanceReport(db: SupabaseClient, f: Filters): Promise<ReportDoc> {
  const b = await base(db, f);
  const ids = b.courses.map((c) => c.id);
  const att = ids.length ? await all<BusAttendance>(db.from("bus_attendance").select("*").in("course_id", ids)) : [];
  const pids = new Set(b.parts.map((p) => p.id));
  const rows = b.courses.map((c) => {
    const ps = b.parts.filter((p) => p.course_id === c.id);
    const a = att.filter((x) => x.course_id === c.id && pids.has(x.participant_id));
    const pr = a.filter((x) => x.status === "present").length;
    const ab = a.filter((x) => x.status === "absent").length;
    return { course: c.name, date: day(c.start_date), total: ps.length, confirmed: ps.filter((p) => p.rsvp === "confirmed").length, declined: ps.filter((p) => p.rsvp === "declined").length, present: pr, absent: ab, rate: pct(pr, pr + ab), _rate: pctNum(pr, pr + ab) };
  });
  const totP = rows.reduce((s, r) => s + r.present, 0);
  const totA = rows.reduce((s, r) => s + r.absent, 0);
  const sections: Section[] = [
    { kind: "kpis", title: "المؤشرات", items: [
      { label: "الدورات", value: String(b.courses.length) }, { label: "المشاركون", value: String(b.parts.length) },
      { label: "حضروا", value: String(totP) }, { label: "غابوا", value: String(totA) }, { label: "نسبة الحضور", value: pct(totP, totP + totA) },
    ] },
    { kind: "chart", title: "نسبة الحضور لكل دورة", chart: { type: "bar", labels: rows.map((r) => r.course), series: [{ name: "نسبة الحضور", values: rows.map((r) => r._rate), color: "#3E7E2C" }], max: 100, unit: "%" } },
    { kind: "table", title: "الحضور حسب الدورة", sheet: "حسب الدورة", columns: [
      { key: "course", label: "الدورة", width: 28 }, { key: "date", label: "التاريخ", width: 14 }, { key: "total", label: "المسجلون", num: true }, { key: "confirmed", label: "مؤكد", num: true },
      { key: "declined", label: "معتذر", num: true }, { key: "present", label: "حاضر", num: true }, { key: "absent", label: "غائب", num: true }, { key: "rate", label: "نسبة الحضور" },
    ], rows: rows.map(({ _rate, ...r }) => (void _rate, r)) },
    { kind: "table", title: "الأسماء", sheet: "الأسماء", columns: [
      { key: "course", label: "الدورة", width: 28 }, { key: "name", label: "المشارك", width: 22 }, { key: "team", label: "الفريق", num: true }, { key: "rsvp", label: "الرد" }, { key: "status", label: "الحضور" }, { key: "time", label: "وقت التسجيل", width: 18 },
    ], rows: b.parts.map((p) => {
      const a = att.find((x) => x.participant_id === p.id);
      return { course: b.courses.find((c) => c.id === p.course_id)?.name ?? "", name: p.full_name, team: p.team, rsvp: RSVP_LABELS[p.rsvp ?? "pending"], status: a ? (a.status === "present" ? "حاضر" : "غائب") : p.rsvp === "declined" ? "معتذر" : "لم يُسجّل", time: d(a?.marked_at) };
    }) },
  ];
  return doc("attendance", b, sections);
}

// ======================================================================= 3. Communication log
export async function commsReport(db: SupabaseClient, f: Filters): Promise<ReportDoc> {
  const b = await base(db, f);
  const ids = b.courses.map((c) => c.id);
  const pids = new Set(b.parts.map((p) => p.id));
  const msgs = ids.length ? await all<JourneyMessage>(db.from("journey_messages").select("*").in("course_id", ids).order("created_at").limit(5000)) : [];
  const mine = msgs.filter((m) => !m.participant_id || pids.has(m.participant_id)).filter((m) => !f.team || (m.participant_id && pids.has(m.participant_id)));
  const pname = new Map(b.parts.map((p) => [p.id, p.full_name]));
  const cname = new Map(b.courses.map((c) => [c.id, c.name]));
  const dir: Record<string, string> = { out: "صادر", in: "وارد", internal: "داخلي" };
  const sections: Section[] = [
    { kind: "kpis", title: "المؤشرات", items: [
      { label: "رسائل صادرة", value: String(mine.filter((m) => m.direction === "out" && m.channel === "whatsapp").length) },
      { label: "رسائل واردة", value: String(mine.filter((m) => m.direction === "in" && m.channel === "whatsapp").length) },
      { label: "اتصالات", value: String(mine.filter((m) => m.channel === "call" && m.kind === "call").length) },
      { label: "فشل الإرسال", value: String(mine.filter((m) => m.status === "failed").length) },
      { label: "ملاحظات الموظفين", value: String(mine.filter((m) => m.channel === "note").length) },
    ] },
    { kind: "table", title: "السجل الكامل", sheet: "السجل", columns: [
      { key: "time", label: "الوقت", width: 18 }, ...(b.courses.length > 1 ? [{ key: "course", label: "الدورة", width: 22 }] : []), { key: "name", label: "المشارك", width: 20 },
      { key: "channel", label: "القناة", width: 9 }, { key: "dir", label: "الاتجاه", width: 8 }, { key: "type", label: "النوع", width: 16 }, { key: "content", label: "المحتوى", width: 60 }, { key: "result", label: "النتيجة", width: 10 },
    ], rows: mine.map((m) => ({
      time: d(m.created_at), course: cname.get(m.course_id) ?? "", name: m.participant_id ? pname.get(m.participant_id) ?? "" : "—",
      channel: CHANNEL_LABELS[m.channel] ?? m.channel, dir: dir[m.direction], type: MESSAGE_KIND_LABELS[m.kind] ?? m.kind,
      content: (m.body ?? "").replace(/\s+/g, " ").slice(0, 160) + ((m.body ?? "").length > 160 ? "…" : ""),
      result: CALL_OUTCOME_LABELS[m.status] ?? STATUS_TXT[m.status] ?? m.status,
    })), empty: "لا توجد رسائل" },
  ];
  return doc("comms", b, sections);
}

// ======================================================================= 4. Feedback
export async function feedbackReport(db: SupabaseClient, f: Filters): Promise<ReportDoc> {
  const b = await base(db, f);
  const ids = b.courses.map((c) => c.id);
  const pids = new Set(b.parts.map((p) => p.id));
  const fb = (ids.length ? await all<FeedbackResponse>(db.from("feedback_responses").select("*").in("course_id", ids)) : []).filter((x) => pids.has(x.participant_id));
  const qs = ["q1", "q2", "q3", "q4", "q5"] as const;
  const qa = qs.map((q) => r1(avg(fb.map((x) => x[q]))));
  const overall = r1(avg(fb.map((x) => avg(qs.map((q) => x[q])))));
  const sections: Section[] = [
    { kind: "kpis", title: "المؤشرات", items: [
      { label: "الردود", value: String(fb.length) }, { label: "نسبة الاستجابة", value: pct(fb.length, b.parts.filter((p) => p.rsvp !== "declined").length) },
      { label: "المتوسط العام", value: fb.length ? `${overall} / 5` : "—" }, ...FEEDBACK_SHORT.map((l, i) => ({ label: l, value: fb.length ? `${qa[i]}` : "—" })),
    ] },
    { kind: "chart", title: "متوسط كل سؤال (من 5)", chart: { type: "bar", labels: FEEDBACK_SHORT, series: [{ name: "المتوسط", values: qa, color: "#E3BC04" }], max: 5 } },
    { kind: "table", title: "الأسئلة", sheet: "الأسئلة", columns: [{ key: "q", label: "السؤال", width: 46 }, { key: "avg", label: "المتوسط", num: true }, { key: "n", label: "الردود", num: true }],
      rows: FEEDBACK_QUESTIONS.map((q, i) => ({ q, avg: fb.length ? qa[i] : null, n: fb.length })) },
    { kind: "table", title: "المقارنة بين الدورات", sheet: "مقارنة الدورات", columns: [
      { key: "course", label: "الدورة", width: 28 }, { key: "n", label: "الردود", num: true }, ...FEEDBACK_SHORT.map((l, i) => ({ key: qs[i], label: l, num: true })), { key: "overall", label: "العام", num: true },
    ], rows: b.courses.map((c) => {
      const xs = fb.filter((x) => x.course_id === c.id);
      const row: Record<string, Cell> = { course: c.name, n: xs.length };
      qs.forEach((q) => (row[q] = xs.length ? r1(avg(xs.map((x) => x[q]))) : null));
      row.overall = xs.length ? r1(avg(xs.map((x) => avg(qs.map((q) => x[q]))))) : null;
      return row;
    }) },
    { kind: "table", title: "التعليقات", sheet: "التعليقات", columns: [{ key: "course", label: "الدورة", width: 24 }, { key: "name", label: "المشارك", width: 20 }, { key: "avg", label: "متوسطه", num: true }, { key: "comment", label: "التعليق", width: 60 }],
      rows: fb.filter((x) => x.comment).map((x) => ({ course: b.courses.find((c) => c.id === x.course_id)?.name ?? "", name: b.parts.find((p) => p.id === x.participant_id)?.full_name ?? "", avg: r1(avg(qs.map((q) => x[q]))), comment: x.comment })), empty: "لا توجد تعليقات" },
  ];
  if (b.courses.length > 1) sections.splice(2, 0, { kind: "chart", title: "المتوسط العام لكل دورة", chart: { type: "bar", labels: b.courses.map((c) => c.name), series: [{ name: "المتوسط", values: b.courses.map((c) => { const xs = fb.filter((x) => x.course_id === c.id); return xs.length ? r1(avg(xs.map((x) => avg(qs.map((q) => x[q]))))) : 0; }) }], max: 5 } });
  return doc("feedback", b, sections);
}

// ======================================================================= 5. Overview (admin)
export async function overviewReport(db: SupabaseClient, f: Filters): Promise<ReportDoc> {
  const b = await base(db, f);
  const ids = b.courses.map((c) => c.id);
  const [att, fb, ins, tasks] = ids.length
    ? await Promise.all([
        all<BusAttendance>(db.from("bus_attendance").select("*").in("course_id", ids)),
        all<FeedbackResponse>(db.from("feedback_responses").select("*").in("course_id", ids)),
        all<JourneyMessage>(db.from("journey_messages").select("course_id,ai,body,created_at").in("course_id", ids).eq("direction", "in").eq("kind", "inbound_text").not("ai", "is", null)),
        all<StaffTask>(db.from("staff_tasks").select("*").in("course_id", ids)),
      ])
    : [[], [], [], []];
  const month = (iso: string) => iso.slice(0, 7);
  const cMonth = new Map(b.courses.map((c) => [c.id, month(c.start_date)]));
  const months = [...new Set(b.courses.map((c) => month(c.start_date)))].sort();
  const monthLabel = (m: string) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString("ar-SA-u-nu-latn-ca-gregory", { month: "short", year: "numeric" });
  const att_m = months.map((m) => att.filter((a) => cMonth.get(a.course_id) === m));
  const rate = att_m.map((xs) => pctNum(xs.filter((a) => a.status === "present").length, xs.length));
  const noShow = att_m.map((xs) => xs.filter((a) => a.status === "absent").length);
  const qs = ["q1", "q2", "q3", "q4", "q5"] as const;
  const fbAvg = months.map((m) => { const xs = fb.filter((x) => cMonth.get(x.course_id) === m); return xs.length ? r1(avg(xs.map((x) => avg(qs.map((q) => x[q]))))) : 0; });
  const doneMonths = [...new Set(tasks.filter((t) => t.done_at).map((t) => month(t.done_at!)))].sort();
  const cats = new Map<string, number>();
  ins.forEach((m) => { const k = (m.ai?.category as string) || "other"; cats.set(k, (cats.get(k) ?? 0) + 1); });
  const topCats = [...cats].sort((a, b2) => b2[1] - a[1]).slice(0, 8);
  const totalP = att.filter((a) => a.status === "present").length;
  const sections: Section[] = [
    { kind: "kpis", title: "المؤشرات", items: [
      { label: "الدورات", value: String(b.courses.length) }, { label: "المشاركون", value: String(b.parts.length) },
      { label: "نسبة الحضور", value: pct(totalP, att.length) }, { label: "حالات الغياب", value: String(att.length - totalP) },
      { label: "أسئلة واتساب", value: String(ins.length), hint: `${ins.filter((m) => m.ai?.escalated).length} حُوّلت لموظف` },
      { label: "رضا المشاركين", value: fb.length ? `${r1(avg(fb.map((x) => avg(qs.map((q) => x[q])))))} / 5` : "—" },
      { label: "المهام المنجزة", value: `${tasks.filter((t) => t.status === "done").length} / ${tasks.length}` },
    ] },
    { kind: "chart", title: "نسبة الحضور الشهرية", chart: { type: "line", labels: months.map(monthLabel), series: [{ name: "الحضور", values: rate }], max: 100, unit: "%" } },
    { kind: "chart", title: "اتجاه الغياب (عدد الغائبين شهريًا)", chart: { type: "bar", labels: months.map(monthLabel), series: [{ name: "الغياب", values: noShow, color: "#B42318" }] } },
    { kind: "chart", title: "أكثر أسئلة المشاركين عبر واتساب", chart: { type: "bar", labels: topCats.map(([k]) => FAQ_LABEL[k] ?? k), series: [{ name: "الأسئلة", values: topCats.map(([, n]) => n), color: "#0A6890" }] } },
    { kind: "chart", title: "رضا المشاركين عبر الوقت (من 5)", chart: { type: "line", labels: months.map(monthLabel), series: [{ name: "المتوسط", values: fbAvg, color: "#8A6F00" }], max: 5 } },
    { kind: "chart", title: "المهام المنجزة شهريًا", chart: { type: "bar", labels: doneMonths.map(monthLabel), series: [{ name: "منجزة", values: doneMonths.map((m) => tasks.filter((t) => t.done_at && month(t.done_at) === m).length), color: "#3E7E2C" }] } },
    { kind: "table", title: "المؤشرات الشهرية", sheet: "شهري", columns: [{ key: "m", label: "الشهر", width: 14 }, { key: "courses", label: "الدورات", num: true }, { key: "rate", label: "نسبة الحضور %", num: true }, { key: "noshow", label: "الغياب", num: true }, { key: "fb", label: "رضا المشاركين", num: true }],
      rows: months.map((m, i) => ({ m: monthLabel(m), courses: b.courses.filter((c) => month(c.start_date) === m).length, rate: rate[i], noshow: noShow[i], fb: fbAvg[i] || null })) },
    { kind: "table", title: "أكثر الأسئلة", sheet: "الأسئلة", columns: [{ key: "cat", label: "الموضوع", width: 20 }, { key: "n", label: "العدد", num: true }, { key: "examples", label: "أمثلة", width: 70 }],
      rows: topCats.map(([k, n]) => ({ cat: FAQ_LABEL[k] ?? k, n, examples: ins.filter((m) => ((m.ai?.category as string) || "other") === k).slice(0, 3).map((m) => (m.ai?.summary as string) || m.body).join(" • ") })), empty: "لا توجد أسئلة بعد" },
  ];
  return doc("overview", b, sections);
}

// ======================================================================= 6. Equipment
export async function equipmentReport(db: SupabaseClient, f: Filters): Promise<ReportDoc> {
  const b = await base(db, f);
  const ids = b.courses.map((c) => c.id);
  const orders = ids.length ? await all<{ id: string; course_id: string; status: string; issued_at: string | null; verified_at: string | null }>(db.from("equipment_orders").select("id,course_id,status,issued_at,verified_at").in("course_id", ids)) : [];
  const lines = orders.length ? await all<OrderLine & { items: Pick<Item, "name_ar" | "category"> }>(db.from("order_lines").select("*, items(name_ar,category)").in("order_id", orders.map((o) => o.id))) : [];
  const stock = await all<Item>(db.from("stock_overview").select("*").eq("active", true).order("sort_order"));
  const cOf = (oid: string) => b.courses.find((c) => c.id === orders.find((o) => o.id === oid)?.course_id)?.name ?? "";
  const lost = lines.reduce((s, l) => s + (l.qty_lost || 0), 0);
  const dmg = lines.reduce((s, l) => s + (l.qty_damaged || 0), 0);
  const byItem = new Map<string, number>();
  lines.forEach((l) => { const n = (l.qty_lost || 0) + (l.qty_damaged || 0); if (n) byItem.set(l.items.name_ar, (byItem.get(l.items.name_ar) ?? 0) + n); });
  const top = [...byItem].sort((a, b2) => b2[1] - a[1]).slice(0, 10);
  const sections: Section[] = [
    { kind: "kpis", title: "المؤشرات", items: [
      { label: "طلبات المعدات", value: String(orders.length) }, { label: "مغلقة (مطابقة)", value: String(orders.filter((o) => o.status === "verified").length) },
      { label: "قطع مصروفة", value: String(lines.reduce((s, l) => s + l.qty_issued, 0)) }, { label: "مفقود", value: String(lost) }, { label: "تالف", value: String(dmg) },
    ] },
    { kind: "chart", title: "المفقود والتالف حسب الصنف", chart: { type: "bar", labels: top.map(([k]) => k), series: [{ name: "مفقود + تالف", values: top.map(([, n]) => n), color: "#B42318" }] } },
    { kind: "table", title: "الطلبات", sheet: "الطلبات", columns: [{ key: "course", label: "الدورة", width: 28 }, { key: "status", label: "الحالة" }, { key: "issued", label: "الصرف", width: 18 }, { key: "verified", label: "المطابقة", width: 18 }],
      rows: orders.map((o) => ({ course: b.courses.find((c) => c.id === o.course_id)?.name ?? "", status: STATUS_LABELS[o.status as keyof typeof STATUS_LABELS] ?? o.status, issued: d(o.issued_at), verified: d(o.verified_at) })), empty: "لا توجد طلبات" },
    { kind: "table", title: "تفاصيل الأصناف", sheet: "الأصناف", columns: [
      ...(b.courses.length > 1 ? [{ key: "course", label: "الدورة", width: 24 }] : []), { key: "item", label: "الصنف", width: 22 }, { key: "cat", label: "الفئة" },
      { key: "issued", label: "صُرف", num: true }, { key: "received", label: "استُلم", num: true }, { key: "returned", label: "أُرجع", num: true }, { key: "lost", label: "مفقود", num: true },
      { key: "damaged", label: "تالف", num: true }, { key: "verified", label: "طوبق", num: true }, { key: "notes", label: "ملاحظات", width: 30 },
    ], rows: lines.map((l) => ({
      course: cOf(l.order_id), item: l.items.name_ar, cat: CATEGORY_LABELS[l.items.category], issued: l.qty_issued, received: l.qty_received, returned: l.qty_returned,
      lost: l.qty_lost, damaged: l.qty_damaged, verified: l.qty_verified, notes: [l.receive_note, l.return_note, l.verify_note].filter(Boolean).join(" • "),
    })) },
    { kind: "table", title: "المخزون الحالي", sheet: "المخزون", columns: [{ key: "item", label: "الصنف", width: 24 }, { key: "cat", label: "الفئة" }, { key: "total", label: "الإجمالي", num: true }, { key: "out", label: "في المخيمات", num: true }, { key: "avail", label: "المتاح", num: true }],
      rows: stock.map((s) => ({ item: s.name_ar, cat: CATEGORY_LABELS[s.category], total: s.total_stock, out: s.out_qty ?? 0, avail: s.total_stock - (s.out_qty ?? 0) })) },
  ];
  return doc("equipment", b, sections);
}

// ======================================================================= 7. Evaluation summary
export async function evaluationReport(db: SupabaseClient, f: Filters): Promise<ReportDoc> {
  const b = await base(db, f);
  const ids = b.courses.map((c) => c.id);
  const [evals, fis] = ids.length
    ? await Promise.all([
        all<DailyEvaluation>(db.from("daily_evaluations").select("*").in("course_id", ids)),
        all<FirstImpression>(db.from("first_impressions").select("*").in("course_id", ids)),
      ])
    : [[], []];
  const pids = new Set(b.parts.map((p) => p.id));
  const ev = evals.filter((e) => pids.has(e.participant_id));
  const critAvg = CRITERIA.map((c) => r1(avg(ev.map((e) => e[c.key]))));
  const low = ev.reduce((s, e) => s + CRITERIA.filter((c) => e[c.key] <= 2).length, 0);
  const teams = [...new Set(b.parts.map((p) => `${p.course_id}|${p.team}`))];
  const sections: Section[] = [
    { kind: "kpis", title: "المؤشرات", items: [
      { label: "المشاركون المقيَّمون", value: `${new Set(ev.map((e) => e.participant_id)).size} / ${b.parts.length}` },
      { label: "أيام التقييم", value: String(ev.length) }, { label: "المتوسط العام", value: ev.length ? `${r1(avg(critAvg))} / 5` : "—" },
      { label: "تقييمات منخفضة (≤2)", value: String(low) },
    ] },
    { kind: "chart", title: "متوسط المعايير (من 5)", chart: { type: "bar", labels: CRITERIA.map((c) => c.label), series: [{ name: "المتوسط", values: critAvg }], max: 5 } },
    { kind: "table", title: "المشاركون", sheet: "المشاركون", columns: [
      { key: "name", label: "المشارك", width: 22 }, ...(b.courses.length > 1 ? [{ key: "course", label: "الدورة", width: 24 }] : []), { key: "team", label: "الفريق", num: true },
      { key: "fi", label: "الانطباع الأول", num: true }, ...CRITERIA.map((c) => ({ key: c.key, label: c.label, num: true })), { key: "overall", label: "المتوسط", num: true }, { key: "days", label: "الأيام", num: true },
    ], rows: b.parts.map((p) => {
      const xs = ev.filter((e) => e.participant_id === p.id);
      const row: Record<string, Cell> = { name: p.full_name, course: b.courses.find((c) => c.id === p.course_id)?.name ?? "", team: p.team, fi: fis.find((x) => x.participant_id === p.id)?.rating ?? null, days: xs.length };
      CRITERIA.forEach((c) => (row[c.key] = xs.length ? r1(avg(xs.map((e) => e[c.key]))) : null));
      row.overall = xs.length ? r1(avg(CRITERIA.map((c) => avg(xs.map((e) => e[c.key]))))) : null;
      return row;
    }) },
    { kind: "table", title: "متوسط الفرق", sheet: "الفرق", columns: [{ key: "team", label: "الفريق", width: 30 }, ...CRITERIA.map((c) => ({ key: c.key, label: c.label, num: true })), { key: "overall", label: "المتوسط", num: true }],
      rows: teams.map((t) => {
        const [cid, team] = t.split("|");
        const tp = new Set(b.parts.filter((p) => p.course_id === cid && String(p.team) === team).map((p) => p.id));
        const xs = ev.filter((e) => tp.has(e.participant_id));
        const row: Record<string, Cell> = { team: `${b.courses.length > 1 ? `${b.courses.find((c) => c.id === cid)?.name} · ` : ""}الفريق ${team}` };
        CRITERIA.forEach((c) => (row[c.key] = xs.length ? r1(avg(xs.map((e) => e[c.key]))) : null));
        row.overall = xs.length ? r1(avg(CRITERIA.map((c) => avg(xs.map((e) => e[c.key]))))) : null;
        return row;
      }) },
  ];
  return doc("evaluation", b, sections);
}

export const BUILDERS: Record<string, (db: SupabaseClient, f: Filters) => Promise<ReportDoc>> = {
  journey: journeyReport, attendance: attendanceReport, comms: commsReport, feedback: feedbackReport,
  overview: overviewReport, equipment: equipmentReport, evaluation: evaluationReport,
};

export const generatedLabel = (dt: Date) => fmtRiyadh(dt);
export const todayRiyadh = () => riyadhParts(new Date()).date;
