/**
 * Participant journey — definitions shared by the server engine and the staff screens.
 * No secrets and no server imports here.
 */
import type { BusAttendance, Course, JourneyCall, JourneyMessage, Participant, Rsvp } from "../types";

// ------------------------------------------------------------------ Riyadh time (UTC+3, no DST)
export const RIYADH_OFFSET_MS = 3 * 3600_000;

/** Wall-clock parts of a moment in Asia/Riyadh. */
export function riyadhParts(d: Date) {
  const r = new Date(d.getTime() + RIYADH_OFFSET_MS);
  return { y: r.getUTCFullYear(), m: r.getUTCMonth() + 1, d: r.getUTCDate(), h: r.getUTCHours(), min: r.getUTCMinutes(), date: r.toISOString().slice(0, 10) };
}
/** The moment (UTC) of a Riyadh wall-clock date + time ("HH:MM"). */
export function riyadhAt(date: string, time = "00:00"): Date {
  const [h, m] = time.split(":").map(Number);
  const base = new Date(`${date}T00:00:00Z`).getTime();
  return new Date(base + ((h || 0) * 60 + (m || 0)) * 60_000 - RIYADH_OFFSET_MS);
}
export function addDaysISO(date: string, n: number) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export function isQuiet(d: Date, quietStart: number, quietEnd: number) {
  const h = riyadhParts(d).h;
  return quietStart > quietEnd ? h >= quietStart || h < quietEnd : h >= quietStart && h < quietEnd;
}
/** First moment at or after `d` that is outside quiet hours. */
export function nextAllowed(d: Date, quietStart: number, quietEnd: number): Date {
  if (!isQuiet(d, quietStart, quietEnd)) return d;
  const p = riyadhParts(d);
  const day = p.h >= quietEnd ? addDaysISO(p.date, 1) : p.date;
  return riyadhAt(day, `${String(quietEnd).padStart(2, "0")}:00`);
}
export function fmtRiyadh(d: string | Date, withTime = true) {
  return new Date(d).toLocaleString("ar-SA-u-nu-latn-ca-gregory", {
    timeZone: "Asia/Riyadh", year: "numeric", month: "short", day: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
  });
}
export function fmtTime(t: string | null | undefined) {
  if (!t) return "—";
  const [h, m] = t.split(":").map(Number);
  const pm = h >= 12;
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, "0")} ${pm ? "مساءً" : "صباحًا"}`;
}

/** Departure moment of a course (start date at the bus time, Riyadh). */
export function departureAt(c: Pick<Course, "start_date" | "bus_time">) {
  return riyadhAt(c.start_date, (c.bus_time ?? "07:00").slice(0, 5));
}
export function courseEndDate(c: Pick<Course, "start_date" | "days">) {
  return addDaysISO(c.start_date, c.days - 1);
}

// ------------------------------------------------------------------ Labels
export const RSVP_LABELS: Record<Rsvp, string> = {
  pending: "بانتظار الرد",
  confirmed: "مؤكد",
  declined: "معتذر",
  no_response: "لم يرد",
};

export const DECLINE_REASONS: { id: string; title: string }[] = [
  { id: "dr_health", title: "ظرف صحي" },
  { id: "dr_work", title: "ارتباط دراسي أو عملي" },
  { id: "dr_family", title: "ظرف عائلي" },
  { id: "dr_travel", title: "سفر" },
  { id: "dr_other", title: "سبب آخر" },
];

export const BUTTONS = {
  rsvp: [
    { id: "rsvp_yes", title: "سأحضر ✅" },
    { id: "rsvp_no", title: "أعتذر ❌" },
    { id: "rsvp_question", title: "عندي استفسار ❓" },
  ],
  final: [
    { id: "final_confirm", title: "مؤكد حضوري" },
    { id: "rsvp_no", title: "أعتذر ❌" },
    { id: "rsvp_question", title: "عندي استفسار ❓" },
  ],
};

export const MESSAGE_KIND_LABELS: Record<string, string> = {
  invitation: "دعوة",
  reminder1: "التذكير الأول",
  reminder2: "التذكير الثاني",
  report_link: "رابط التقرير",
  feedback: "استبيان التقييم",
  pre_assessment: "التقييم الذاتي قبل الرحلة",
  followup: "متابعة بعد شهر",
  family_update: "تحديث للعائلة",
  confirm_ack: "تأكيد الحضور",
  final_confirm_ack: "تأكيد نهائي",
  decline_ask: "سؤال عن سبب الاعتذار",
  decline_thanks: "شكر على الإفادة",
  question_prompt: "طلب كتابة السؤال",
  assistant_reply: "رد المساعد الذكي",
  escalation: "تحويل لموظف",
  staff_reply: "رد الموظف",
  opt_out_ack: "إيقاف الرسائل",
  inbound_text: "رسالة من المشارك",
  inbound_button: "زر من المشارك",
  call: "اتصال آلي",
  note: "ملاحظة داخلية",
  manual_contact: "تواصل يدوي",
  no_show: "غياب في الباص",
  no_response: "لم يرد",
  consent_missing: "لا توجد موافقة",
};

export const CHANNEL_LABELS: Record<string, string> = { whatsapp: "واتساب", call: "اتصال", email: "بريد", note: "ملاحظة", system: "النظام" };

export const CALL_OUTCOME_LABELS: Record<string, string> = {
  confirmed: "أكد الحضور",
  declined: "اعتذر",
  question: "سأل وأُجيب",
  wants_human: "طلب موظفًا",
  no_answer: "لم يرد",
  failed: "فشل الاتصال",
};
export const CALL_STATUS_LABELS: Record<string, string> = {
  scheduled: "مجدول", in_progress: "جارٍ", completed: "مكتمل", no_answer: "لم يرد", failed: "فشل", cancelled: "ملغى",
};

export const TASK_KIND_LABELS: Record<string, string> = {
  escalation: "سؤال محوّل",
  human_request: "طلب التحدث لموظف",
  call_failed: "فشل الاتصال",
  no_response: "لم يرد",
  no_consent: "لا توجد موافقة",
  no_show: "غياب",
  manual: "مهمة يدوية",
};
export const TASK_STATUS_LABELS: Record<string, string> = { open: "مفتوحة", in_progress: "قيد العمل", done: "منجزة" };

export const NOTIFICATION_KINDS: { id: string; label: string; hint: string }[] = [
  { id: "declined", label: "اعتذار مشارك", hint: "عند اعتذار مشارك عن الحضور" },
  { id: "escalated", label: "سؤال يحتاج موظفًا", hint: "سؤال حساس أو لم يستطع المساعد الإجابة عنه" },
  { id: "call_failed", label: "فشل الاتصال", hint: "بعد فشل الاتصال الآلي مرتين أو طلب موظف" },
  { id: "no_response_24h", label: "لم يرد قبل الانطلاق", hint: "مشارك لم يؤكد قبل 24 ساعة من الانطلاق" },
  { id: "no_show", label: "غياب في الباص", hint: "عند تسجيل مشارك غائبًا يوم الانطلاق" },
  { id: "task_assigned", label: "مهمة جديدة", hint: "عند إسناد مهمة لك" },
  { id: "daily_summary", label: "الملخص اليومي", hint: "8 صباحًا: الدورات القادمة والمهام المفتوحة" },
];
export type NotifPrefs = Record<string, { in_app: boolean; push: boolean; email: boolean }>;
export function prefFor(prefs: NotifPrefs | null | undefined, kind: string) {
  return prefs?.[kind] ?? { in_app: true, push: true, email: false };
}

export const FAQ_CATEGORIES: { id: string; label: string }[] = [
  { id: "what_to_wear", label: "ماذا ألبس" },
  { id: "what_to_bring", label: "ماذا أحضر" },
  { id: "location", label: "الموقع ونقطة التجمع" },
  { id: "dates", label: "المواعيد" },
  { id: "food", label: "الطعام" },
  { id: "medical", label: "الصحة والأدوية" },
  { id: "contact", label: "التواصل" },
  { id: "transport", label: "النقل" },
  { id: "cancellation", label: "الإلغاء والاعتذار" },
  { id: "complaint", label: "شكوى" },
  { id: "other", label: "أخرى" },
];
export const FAQ_LABEL = Object.fromEntries(FAQ_CATEGORIES.map((c) => [c.id, c.label]));

export const FEEDBACK_QUESTIONS = [
  "كيف تقيّم تجربتك العامة في الرحلة؟",
  "كيف تقيّم المدربين وقادة الفرق؟",
  "كيف تقيّم الأنشطة والتحديات؟",
  "كيف تقيّم التنظيم (الباص، الطعام، المخيم)؟",
  "ما مدى رغبتك في أن توصي أصدقاءك بالرحلة؟",
];
export const FEEDBACK_SHORT = ["التجربة العامة", "المدربون", "الأنشطة", "التنظيم", "التوصية"];

// ------------------------------------------------------------------ Message templates
export const TEMPLATE_VARS = ["{name}", "{full_name}", "{course}", "{date}", "{bus_time}", "{meeting_point}", "{map_link}", "{packing_list}", "{camp_rules}", "{emergency_contact}", "{whatsapp_number}", "{report_link}", "{feedback_link}", "{assessment_link}", "{followup_link}", "{days_left}"];

export const TEMPLATE_DEFS: { key: string; label: string; hint: string }[] = [
  { key: "invitation", label: "الدعوة", hint: "تُرسل عند التسجيل، مع أزرار: سأحضر / أعتذر / عندي استفسار" },
  { key: "confirm_ack", label: "شكر على التأكيد", hint: "بعد الضغط على «سأحضر»" },
  { key: "decline_ask", label: "سؤال عن سبب الاعتذار", hint: "بعد «أعتذر»، مع خيارات الأسباب" },
  { key: "decline_thanks", label: "شكر بعد ذكر السبب", hint: "" },
  { key: "question_prompt", label: "طلب كتابة السؤال", hint: "بعد «عندي استفسار»" },
  { key: "reminder1", label: "التذكير الأول", hint: "قبل الرحلة بعدد الأيام المحدد: الباص ونقطة التجمع وقائمة التجهيز والتعليمات" },
  { key: "reminder2", label: "التذكير الثاني", hint: "قبل الرحلة بيوم، مع زر «مؤكد حضوري»" },
  { key: "final_confirm_ack", label: "شكر على التأكيد النهائي", hint: "" },
  { key: "escalation", label: "تحويل السؤال لموظف", hint: "عندما يكون السؤال حساسًا أو غير واضح" },
  { key: "family_update", label: "تحديث يومي للعائلة", hint: "أثناء المعسكر، إن فُعّل للدورة (رسالة عامة دون تقييمات)" },
  { key: "report_link", label: "رابط التقرير", hint: "بعد اعتماد المدرب للتقرير النهائي" },
  { key: "pre_assessment", label: "التقييم الذاتي قبل الرحلة", hint: "مع التذكير الأول: يقيّم المشارك نفسه قبل الرحلة لنقيس أثرها" },
  { key: "feedback", label: "استبيان التقييم", hint: "بعد انتهاء المعسكر بيومين: التجربة، والمدربون، والأنشطة، والتقييم الذاتي" },
  { key: "followup", label: "متابعة بعد شهر", hint: "بعد الرحلة بشهر: هل استمر الأثر؟" },
  { key: "opt_out_ack", label: "تأكيد إيقاف الرسائل", hint: "عندما يرسل المشارك «إيقاف»" },
  { key: "call_script", label: "نص الاتصال الآلي", hint: "افتتاحية المكالمة الآلية (لهجة سعودية ودودة)" },
];

export const DEFAULT_TEMPLATES: Record<string, string> = {
  invitation:
    "مرحبًا {name} 👋\nيسعدنا انضمامك إلى «{course}» مع أوتوورد باوند السعودية.\n📅 تبدأ الرحلة يوم {date}\n🚌 موعد الباص: {bus_time}\n📍 نقطة التجمع: {meeting_point}\n\nهل ستحضر معنا؟ اختر من الأزرار بالأسفل.",
  confirm_ack: "رائع يا {name}! تم تأكيد حضورك ✅\nسنرسل لك التفاصيل والتذكير قبل الرحلة.",
  decline_ask: "نأسف لعدم تمكنك من الحضور يا {name}. هل تخبرنا بالسبب؟",
  decline_thanks: "شكرًا لإفادتك 🌿 نتمنى أن نراك في رحلة قادمة.",
  question_prompt: "تفضل، اكتب سؤالك هنا وسنجيبك مباشرة.",
  reminder1:
    "تذكير برحلتك «{course}» بعد {days_left} أيام 🏕️\n🚌 موعد الباص: {bus_time} يوم {date}\n📍 نقطة التجمع: {meeting_point}\n🗺️ الموقع: {map_link}\n\n🎒 قائمة التجهيز:\n{packing_list}\n\n📋 تعليمات المعسكر:\n{camp_rules}\n\n☎️ للطوارئ: {emergency_contact}",
  reminder2:
    "غدًا نبدأ رحلة «{course}» 🌄\n🚌 يتحرك الباص الساعة {bus_time} من {meeting_point}\n🗺️ {map_link}\n\nفضلًا أكّد حضورك بالضغط على الزر.",
  final_confirm_ack: "تم تأكيد حضورك ✅ نراك غدًا الساعة {bus_time} في {meeting_point}.",
  escalation: "شكرًا على سؤالك يا {name} 🙏 سيتواصل معك أحد أعضاء فريقنا قريبًا.\nللاستفسار: {whatsapp_number}",
  family_update:
    "تحية طيبة 🌿\nنطمئنكم على {name}: برنامج «{course}» مستمر اليوم بخير مع فريق أوتوورد باوند السعودية.\nللتواصل عند الحاجة: {emergency_contact}",
  report_link: "مرحبًا {name} 🌄\nشكرًا لمشاركتك في «{course}». هذا تقريرك الشخصي وشهادة رحلتك:\n{report_link}",
  feedback: "يا {name}، يهمنا رأيك في «{course}» 🙏\nأسئلة قصيرة عن التجربة والمدربين والأنشطة (دقيقتان):\n{feedback_link}",
  pre_assessment: "يا {name}، قبل رحلة «{course}» 🌄\nخمسة أسئلة قصيرة تقيّم فيها نفسك اليوم، لنعرف بعد الرحلة كم تغيّرت:\n{assessment_link}",
  followup: "مرحبًا {name} 🌿 مرّ شهر على رحلة «{course}».\nخمسة أسئلة قصيرة: كيف ترى نفسك الآن؟\n{followup_link}",
  opt_out_ack: "تم إيقاف الرسائل التلقائية. للتواصل معنا: {whatsapp_number}",
  call_script:
    "السلام عليكم، معك المساعد الآلي من أوتوورد باوند السعودية. أتصل عليك بخصوص رحلة «{course}» يوم {date}. حبينا نتأكد: بتكون معنا إن شاء الله؟",
};

export interface TemplateVars {
  participant: Pick<Participant, "full_name" | "report_token" | "feedback_token">;
  course: Pick<Course, "name" | "start_date" | "bus_time" | "meeting_point" | "meeting_map_url" | "packing_list" | "camp_rules" | "emergency_contact">;
  whatsappNumber?: string | null;
  siteUrl: string;
  now?: Date;
}
export function templateValues(v: TemplateVars): Record<string, string> {
  const daysLeft = v.now ? Math.max(0, Math.round((departureAt(v.course).getTime() - v.now.getTime()) / 86400_000)) : 0;
  return {
    name: v.participant.full_name.split(/\s+/)[0],
    full_name: v.participant.full_name,
    course: v.course.name,
    date: fmtRiyadh(riyadhAt(v.course.start_date, "12:00"), false),
    bus_time: fmtTime(v.course.bus_time),
    meeting_point: v.course.meeting_point || "سيُعلن لاحقًا",
    map_link: v.course.meeting_map_url || "",
    packing_list: v.course.packing_list || "—",
    camp_rules: v.course.camp_rules || "—",
    emergency_contact: v.course.emergency_contact || v.whatsappNumber || "—",
    whatsapp_number: v.whatsappNumber || v.course.emergency_contact || "—",
    report_link: `${v.siteUrl}/r/${v.participant.report_token}`,
    feedback_link: `${v.siteUrl}/f/${v.participant.feedback_token}`,
    assessment_link: `${v.siteUrl}/a/${v.participant.feedback_token}?p=pre`,
    followup_link: `${v.siteUrl}/a/${v.participant.feedback_token}?p=followup`,
    days_left: String(daysLeft),
  };
}
export function renderTemplate(tpl: string, values: Record<string, string>) {
  return tpl.replace(/\{(\w+)\}/g, (m, k) => (k in values ? values[k] : m)).replace(/\n{3,}/g, "\n\n").trim();
}

// ------------------------------------------------------------------ Stages (timeline)
export type StageState = "done" | "current" | "pending" | "skipped" | "warn";
export interface Stage { key: string; label: string; state: StageState; at?: string | null; note?: string }

export interface StageInput {
  participant: Participant;
  course: Course;
  messages: Pick<JourneyMessage, "kind" | "direction" | "created_at" | "status" | "channel">[];
  calls: Pick<JourneyCall, "status" | "outcome" | "created_at" | "ended_at">[];
  attendance?: Pick<BusAttendance, "status" | "marked_at"> | null;
  reportApproved?: boolean;
  feedbackAt?: string | null;
  now: Date;
}

export function computeStages(i: StageInput): Stage[] {
  const p = i.participant;
  const sent = (k: string) => i.messages.find((m) => m.kind === k && m.direction === "out" && m.status !== "skipped" && m.status !== "failed");
  const inv = sent("invitation");
  const r1 = sent("reminder1");
  const r2 = sent("reminder2");
  const rep = sent("report_link");
  const fb = sent("feedback");
  const dep = departureAt(i.course);
  const end = riyadhAt(courseEndDate(i.course), "23:59");
  const declined = p.rsvp === "declined";
  const lastCall = i.calls[0];
  const st = (cond: boolean, fallback: StageState = "pending"): StageState => (cond ? "done" : fallback);

  const stages: Stage[] = [
    { key: "registered", label: "مسجّل", state: "done", at: p.created_at },
    { key: "invited", label: "أُرسلت الدعوة", state: st(!!inv), at: inv?.created_at },
    {
      key: "rsvp", label: p.rsvp === "confirmed" ? "مؤكد" : declined ? "معتذر" : p.rsvp === "no_response" ? "لم يرد" : "التأكيد",
      state: p.rsvp === "confirmed" ? "done" : declined ? "warn" : p.rsvp === "no_response" ? "warn" : "pending",
      at: p.rsvp_at, note: declined && p.decline_reason ? p.decline_reason : undefined,
    },
    { key: "reminder1", label: "التذكير الأول", state: declined && !r1 ? "skipped" : st(!!r1), at: r1?.created_at },
    {
      key: "reminder2", label: "التذكير الثاني", state: declined && !r2 ? "skipped" : st(!!r2), at: r2?.created_at,
      note: p.final_confirmed_at ? "أكّد حضوره نهائيًا" : undefined,
    },
    {
      key: "call", label: "الاتصال الاحتياطي",
      state: !lastCall ? "skipped" : lastCall.status === "completed" ? "done" : lastCall.status === "scheduled" || lastCall.status === "in_progress" ? "current" : "warn",
      at: lastCall?.ended_at ?? lastCall?.created_at,
      note: lastCall ? (lastCall.outcome ? CALL_OUTCOME_LABELS[lastCall.outcome] : CALL_STATUS_LABELS[lastCall.status]) : "لم يكن مطلوبًا",
    },
    {
      key: "departure", label: "يوم الانطلاق",
      state: declined ? "skipped" : i.attendance ? (i.attendance.status === "present" ? "done" : "warn") : "pending",
      at: i.attendance?.marked_at, note: i.attendance ? (i.attendance.status === "present" ? "حاضر" : "غائب") : undefined,
    },
    {
      key: "camp", label: "أثناء المعسكر",
      state: declined || i.attendance?.status === "absent" ? "skipped" : i.now >= end ? "done" : i.now >= dep ? "current" : "pending",
    },
    { key: "completed", label: "انتهى المعسكر", state: declined || i.attendance?.status === "absent" ? "skipped" : st(!!rep, i.reportApproved ? "current" : "pending"), at: rep?.created_at },
    {
      key: "feedback", label: "التقييم", state: declined || i.attendance?.status === "absent" ? "skipped" : i.feedbackAt ? "done" : fb ? "current" : "pending",
      at: i.feedbackAt ?? fb?.created_at, note: i.feedbackAt ? "تم الرد" : fb ? "أُرسل الاستبيان" : undefined,
    },
  ];
  // Mark the first pending stage as current so the timeline reads naturally.
  if (!stages.some((s) => s.state === "current")) {
    const first = stages.find((s) => s.state === "pending");
    if (first) first.state = "current";
  }
  return stages;
}

/** Bucket used by the staff dashboard filters. */
export type Bucket = "confirmed" | "declined" | "no_response" | "pending" | "human" | "attended" | "no_show";
export const BUCKET_LABELS: Record<Bucket, string> = {
  confirmed: "مؤكد", declined: "معتذر", no_response: "لم يرد", pending: "بانتظار الرد", human: "يحتاج متابعة", attended: "حضر", no_show: "غاب",
};
