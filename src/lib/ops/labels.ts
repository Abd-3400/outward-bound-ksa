import type { CourseLifecycle, Priority, ProjectStatus, ProgramStatus, RaciType, TaskStatus, Workstream } from "./types";

export type Tone = "navy" | "forest" | "desert" | "danger" | "muted" | "warn";
type L<K extends string> = Record<K, { label: string; tone: Tone }>;

export const TASK_STATUS: L<TaskStatus> = {
  not_started: { label: "لم تبدأ", tone: "muted" },
  planned: { label: "مخططة", tone: "navy" },
  in_progress: { label: "قيد التنفيذ", tone: "desert" },
  waiting: { label: "بانتظار", tone: "warn" },
  blocked: { label: "متوقفة", tone: "danger" },
  completed: { label: "مكتملة", tone: "forest" },
  cancelled: { label: "ملغاة", tone: "muted" },
};
export const PRIORITY: L<Priority> = {
  critical: { label: "حرجة", tone: "danger" },
  high: { label: "عالية", tone: "warn" },
  medium: { label: "متوسطة", tone: "navy" },
  low: { label: "منخفضة", tone: "muted" },
};
export const PROJECT_STATUS: L<ProjectStatus> = {
  lead: { label: "فرصة", tone: "muted" },
  received: { label: "مستلم", tone: "navy" },
  planning: { label: "تخطيط", tone: "navy" },
  active: { label: "نشط", tone: "desert" },
  on_hold: { label: "معلّق", tone: "warn" },
  closing: { label: "قيد الإغلاق", tone: "warn" },
  completed: { label: "مكتمل", tone: "forest" },
  cancelled: { label: "ملغى", tone: "muted" },
};
export const PROGRAM_STATUS: L<ProgramStatus> = {
  planning: { label: "تخطيط", tone: "navy" },
  active: { label: "نشط", tone: "desert" },
  on_hold: { label: "معلّق", tone: "warn" },
  completed: { label: "مكتمل", tone: "forest" },
  cancelled: { label: "ملغى", tone: "muted" },
};
export const COURSE_STATUS: L<CourseLifecycle> = {
  draft: { label: "مسودة", tone: "muted" },
  planning: { label: "تخطيط", tone: "navy" },
  preparation: { label: "تجهيز", tone: "navy" },
  readiness_review: { label: "مراجعة الجاهزية", tone: "warn" },
  ready: { label: "جاهز", tone: "forest" },
  go: { label: "GO", tone: "forest" },
  no_go: { label: "NO-GO", tone: "danger" },
  in_progress: { label: "قيد التنفيذ", tone: "desert" },
  completed: { label: "مكتمل", tone: "forest" },
  closed: { label: "مغلق", tone: "muted" },
  cancelled: { label: "ملغى", tone: "muted" },
};
/** Allowed manual moves in phase 2; GO / NO-GO and close-out gates arrive with the readiness module. */
export const COURSE_NEXT: Partial<Record<CourseLifecycle, CourseLifecycle[]>> = {
  draft: ["planning", "cancelled"],
  planning: ["preparation", "cancelled"],
  preparation: ["readiness_review", "planning", "cancelled"],
};
export const WORKSTREAM: L<Workstream> = {
  delivery: { label: "تشغيل المشاريع", tone: "navy" },
  internal_development: { label: "تطوير التشغيل", tone: "forest" },
  internal_task: { label: "عمل داخلي", tone: "desert" },
};
export const RACI: Record<RaciType, string> = { accountable: "Accountable — المساءل", responsible: "Responsible — المنفّذ", consulted: "Consulted — المستشار", informed: "Informed — المُبلَّغ" };
export const RISK: L<"low" | "medium" | "high" | "critical"> = {
  low: { label: "منخفض", tone: "forest" }, medium: { label: "متوسط", tone: "warn" }, high: { label: "عالٍ", tone: "danger" }, critical: { label: "حرج", tone: "danger" },
};
export const SIMPLE_STATUS: Record<string, string> = {
  pending: "معلّق", in_progress: "قيد التنفيذ", completed: "مكتمل", missed: "فائت", cancelled: "ملغى", submitted: "مُسلّم", approved: "معتمد",
  rejected: "مرفوض", open: "مفتوح", met: "متحقق", not_met: "غير متحقق", active: "نشط", inactive: "غير نشط",
};
export const PHASES: Record<string, string> = { initiation: "الاستلام", planning: "التخطيط", design: "التصميم", preparation: "التجهيز", delivery: "التنفيذ", execution: "التنفيذ", closeout: "الإغلاق" };
export const HISTORY_FIELDS: Record<string, string> = {
  created: "إنشاء", status: "الحالة", due_date: "الاستحقاق", assignee_user_id: "المسؤول", responsible_role_id: "المسمى المسؤول",
  department_id: "القسم", priority: "الأولوية", progress_percent: "التقدم", approval_status: "الاعتماد",
};
export const ENTITY_LABELS: Record<string, string> = {
  projects: "مشروع", programs: "برنامج", courses: "كورس", tasks: "مهمة", clients: "عميل", task_templates: "قالب", departments: "قسم",
  job_titles: "مسمى", roles: "دور", role_permissions: "صلاحية", project_milestones: "مرحلة", project_deliverables: "مخرج", client_requirements: "متطلب",
  task_assignments: "إسناد RACI", task_dependencies: "اعتمادية", organizations: "المؤسسة", sites: "موقع",
};

/** Today in Riyadh as YYYY-MM-DD (overdue is always judged on the Riyadh calendar). */
export function todayRiyadh(): string {
  return new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);
}
export function isOverdue(t: { due_date: string | null; status: TaskStatus }, today = todayRiyadh()): boolean {
  return !!t.due_date && t.due_date < today && t.status !== "completed" && t.status !== "cancelled";
}
/** Weighted progress, the same formula as project_progress() in the database. */
export function weightedProgress(tasks: { weight: number; progress_percent: number; status: TaskStatus }[]): number {
  const live = tasks.filter((t) => t.status !== "cancelled");
  const w = live.reduce((a, t) => a + Number(t.weight), 0);
  if (!w) return 0;
  return Math.round((live.reduce((a, t) => a + Number(t.weight) * t.progress_percent, 0) / w) * 10) / 10;
}
export const money = (n: number | null | undefined, cur = "SAR") =>
  n == null ? "—" : `${Number(n).toLocaleString("ar-SA-u-nu-latn", { maximumFractionDigits: 2 })} ${cur === "SAR" ? "ر.س" : cur}`;

// ------------------------------------------------------------------ phase 3
export const READINESS: L<"not_ready" | "partial" | "ready" | "not_applicable"> = {
  not_ready: { label: "غير جاهز", tone: "danger" },
  partial: { label: "جزئي", tone: "warn" },
  ready: { label: "جاهز", tone: "forest" },
  not_applicable: { label: "غير منطبق", tone: "muted" },
};
export const INSTRUCTOR_ROLE: Record<string, string> = { lead: "مدرب رئيسي", assistant: "مدرب مساعد", safety: "مسؤول سلامة", specialist: "مختص", trainee: "متدرب" };
export const ASSIGNMENT: L<"proposed" | "confirmed" | "declined" | "cancelled"> = {
  proposed: { label: "مقترح", tone: "navy" }, confirmed: { label: "مؤكد", tone: "forest" }, declined: { label: "معتذر", tone: "danger" }, cancelled: { label: "ملغى", tone: "muted" },
};
export const AVAILABILITY: L<"available" | "limited" | "unavailable"> = {
  available: { label: "متاح", tone: "forest" }, limited: { label: "متاح جزئيًا", tone: "warn" }, unavailable: { label: "غير متاح", tone: "danger" },
};
export const REGISTRATION: L<"invited" | "registered" | "confirmed" | "withdrawn" | "cancelled"> = {
  invited: { label: "مدعو", tone: "muted" }, registered: { label: "مسجل", tone: "navy" }, confirmed: { label: "مؤكد", tone: "forest" },
  withdrawn: { label: "منسحب", tone: "danger" }, cancelled: { label: "ملغى", tone: "muted" },
};
export const ATTENDANCE: Record<string, string> = { pending: "لم يبدأ", attending: "حاضر", partial: "حضور جزئي", absent: "غائب", completed: "أكمل" };
export const DAY_ATTENDANCE: L<"present" | "absent" | "late" | "excused"> = {
  present: { label: "حاضر", tone: "forest" }, absent: { label: "غائب", tone: "danger" }, late: { label: "متأخر", tone: "warn" }, excused: { label: "معذور", tone: "muted" },
};
export const CONSENT: Record<string, string> = { pending: "بانتظار الموافقة", given: "موافق", refused: "رافض", withdrawn: "سحب الموافقة" };
export const PRIVACY: Record<string, string> = { pending: "بانتظار", accepted: "مقبولة", declined: "مرفوضة" };
export const ASSESS: Record<string, string> = { pending: "بانتظار", done: "منجز", not_required: "غير مطلوب" };

// ------------------------------------------------------------------ Phase 4: logistics, equipment, safety
type O = Record<string, { label: string; tone: Tone }>;
const o = (m: Record<string, [string, Tone?]>): O => Object.fromEntries(Object.entries(m).map(([k, [label, tone]]) => [k, { label, tone: tone ?? "navy" }]));
export const SUPPLIER_CAT = o({ transport: ["نقل"], accommodation: ["سكن"], catering: ["إعاشة"], equipment: ["معدات"], venue: ["مكان/قاعة"], medical: ["طبي"], services: ["خدمات"], other: ["أخرى", "muted"] });
export const SUPPLIER_STATUS = o({ active: ["نشط", "forest"], inactive: ["غير نشط", "muted"], blocked: ["محظور", "danger"] });
export const SITE_TYPE = o({ outdoor: ["خارجي"], camp: ["مخيم"], indoor: ["داخلي"], urban: ["حضري"], desert: ["صحراوي"], mountain: ["جبلي"], coastal: ["ساحلي"], other: ["أخرى", "muted"] });
export const PERMIT = o({ not_required: ["لا يلزم", "muted"], pending: ["قيد الإصدار", "warn"], approved: ["معتمد", "forest"], expired: ["منتهي", "danger"], rejected: ["مرفوض", "danger"] });
export const ACTIVE = o({ active: ["نشط", "forest"], inactive: ["غير نشط", "muted"] });
export const LOG_CAT = o({ transportation: ["النقل"], accommodation: ["السكن"], catering: ["الإعاشة"], water: ["المياه"], venue: ["المكان"], permits: ["التصاريح"], other: ["أخرى", "muted"] });
export const LOG_STATUS = o({ pending: ["لم يُطلب", "muted"], requested: ["مطلوب", "warn"], confirmed: ["مؤكد", "navy"], delivered: ["منفّذ", "forest"], cancelled: ["ملغى", "muted"] });
export const ASSET_CAT = o({ climbing: ["تسلق"], camping: ["تخييم"], water: ["مائية"], navigation: ["ملاحة"], safety: ["سلامة"], vehicle: ["مركبات"], electronics: ["إلكترونيات"], first_aid: ["إسعافات"], other: ["أخرى", "muted"] });
export const CONDITION = o({ new: ["جديد", "forest"], good: ["جيد", "forest"], fair: ["مقبول", "navy"], poor: ["ضعيف", "warn"], damaged: ["تالف", "danger"], retired: ["مستبعد", "muted"] });
export const ASSET_STATUS = o({ available: ["متاح", "forest"], allocated: ["مصروف لكورس", "desert"], maintenance: ["في الصيانة", "warn"], retired: ["مستبعد", "muted"], lost: ["مفقود", "danger"] });
export const ALLOC_STATUS = o({ planned: ["مخطط", "navy"], issued: ["مصروف", "desert"], returned: ["مُرجَع", "forest"], cancelled: ["ملغى", "muted"] });
export const MAINT_TYPE = o({ preventive: ["وقائية"], corrective: ["تصحيحية", "warn"], inspection: ["فحص"] });
export const MAINT_STATUS = o({ scheduled: ["مجدولة", "navy"], in_progress: ["جارية", "desert"], completed: ["منجزة", "forest"], cancelled: ["ملغاة", "muted"] });
export const RISK_STATUS = o({ draft: ["مسودة", "muted"], under_review: ["قيد المراجعة", "warn"], approved: ["معتمد", "forest"], closed: ["مغلق", "muted"] });
export const RISK_LEVEL = o({ low: ["منخفض", "forest"], medium: ["متوسط", "warn"], high: ["مرتفع", "danger"] });
export const PLAN_STATUS = o({ draft: ["مسودة", "muted"], submitted: ["مقدمة للاعتماد", "warn"], approved: ["معتمدة", "forest"], rejected: ["مرفوضة", "danger"], superseded: ["إصدار سابق", "muted"] });
export const SEVERITY = o({ minor: ["بسيط", "navy"], moderate: ["متوسط", "warn"], major: ["كبير", "danger"], critical: ["حرج", "danger"] });
export const INVESTIGATION = o({ reported: ["مُبلَّغ", "warn"], under_investigation: ["قيد التحقيق", "desert"], action_required: ["بانتظار إجراءات", "warn"], closed: ["مغلق", "forest"] });
export const CA_STATUS = o({ open: ["مفتوح", "warn"], in_progress: ["قيد التنفيذ", "desert"], completed: ["منجز — بانتظار التحقق", "navy"], verified: ["تم التحقق", "forest"], cancelled: ["ملغى", "muted"] });
export const CA_SOURCE = o({ incident: ["حادث"], risk: ["تقييم مخاطر"], inspection: ["فحص"], audit: ["تدقيق"], lesson: ["درس مستفاد"], other: ["أخرى", "muted"] });
export const LESSON_CAT = o({ operations: ["التشغيل"], safety: ["السلامة"], program: ["البرنامج"], logistics: ["اللوجستيات"], client: ["العميل"], instructors: ["المدربون"], finance: ["المالية"], other: ["أخرى", "muted"] });
export const LESSON_STATUS = o({ new: ["جديد", "warn"], reviewed: ["تمت مراجعته", "navy"], applied: ["مطبّق", "forest"], rejected: ["غير معتمد", "muted"] });
export const QC_TYPE = o({ course_delivery: ["تنفيذ الكورس"], site: ["الموقع"], equipment: ["المعدات"], documentation: ["التوثيق"], client_feedback: ["رضا العميل"], audit: ["تدقيق"] });
export const QC_RESULT = o({ pass: ["مطابق", "forest"], minor_findings: ["ملاحظات بسيطة", "warn"], major_findings: ["ملاحظات جوهرية", "danger"], fail: ["غير مطابق", "danger"] });
export const LIKERT5 = o({ "1": ["1 — نادر/طفيف"], "2": ["2"], "3": ["3 — محتمل/متوسط"], "4": ["4"], "5": ["5 — شبه مؤكد/كارثي"] });
export const riskLevel = (score: number | null | undefined) => (score == null ? null : score >= 15 ? "high" : score >= 8 ? "medium" : "low");

// ------------------------------------------------------------------ Phase 5: finance
export const BUDGET_STATUS = o({ draft: ["مسودة", "muted"], submitted: ["بانتظار الاعتماد", "warn"], approved: ["معتمدة", "forest"], rejected: ["مرفوضة", "danger"], superseded: ["إصدار سابق", "muted"], closed: ["مغلقة", "navy"] });
export const APPROVAL = o({ draft: ["مسودة", "muted"], submitted: ["بانتظار الاعتماد", "warn"], approved: ["معتمد", "forest"], rejected: ["مرفوض", "danger"], cancelled: ["ملغى", "muted"] });
export const PR_STATUS = o({ open: ["مفتوح", "navy"], ordered: ["تم الطلب", "desert"], received: ["تم الاستلام", "forest"], closed: ["مغلق", "muted"], cancelled: ["ملغى", "muted"] });
export const COMMIT_STATUS = o({ open: ["قائم", "warn"], partially_invoiced: ["مفوتر جزئيًا", "desert"], fulfilled: ["مكتمل", "forest"], cancelled: ["ملغى", "muted"] });
export const PAYMENT = o({ unpaid: ["غير مدفوع", "warn"], partially_paid: ["مدفوع جزئيًا", "desert"], paid: ["مدفوع", "forest"] });
export const CURRENCY = o({ SAR: ["ريال سعودي SAR"], USD: ["دولار USD"], EUR: ["يورو EUR"], AED: ["درهم AED"], GBP: ["جنيه GBP"] });

// ------------------------------------------------------------------ Phase 6: internal operations
export const PRIO = o({ critical: ["حرجة", "danger"], high: ["عالية", "warn"], medium: ["متوسطة", "navy"], low: ["منخفضة", "muted"] });
export const DEV_AREA = o({ PROCESS: ["العمليات والإجراءات"], PROGRAM: ["البرامج والأنشطة"], INSTRUCTOR: ["قدرات المدربين"], SAFETY: ["نظام السلامة"], SITES: ["المواقع والطاقة"],
  ASSETS: ["الأصول واللوجستيات"], QUALITY: ["الجودة والتحسين"], KPI: ["مؤشرات الأداء"], TECH: ["التقنية والأتمتة"] });
export const INIT_STATUS = o({ backlog: ["مقترحة", "muted"], planned: ["مخططة", "navy"], in_progress: ["قيد التنفيذ", "desert"], waiting: ["بانتظار", "warn"], blocked: ["متوقفة", "danger"], completed: ["مكتملة", "forest"], cancelled: ["ملغاة", "muted"] });
export const PROGRESS_METHOD = o({ tasks: ["من المهام"], manual: ["يدوي"] });
export const DELIV_STATUS = o({ pending: ["لم يبدأ", "muted"], in_progress: ["قيد الإعداد", "desert"], submitted: ["مقدم للاعتماد", "warn"], approved: ["معتمد", "forest"], rejected: ["مرفوض", "danger"], cancelled: ["ملغى", "muted"] });
export const SOP_CAT = o({ operations: ["التشغيل"], safety: ["السلامة"], programs: ["البرامج"], logistics: ["اللوجستيات"], finance: ["المالية"], hr: ["الموارد البشرية"], quality: ["الجودة"], other: ["أخرى", "muted"] });
export const SOP_STATUS = o({ draft: ["مسودة", "muted"], under_review: ["قيد المراجعة", "warn"], approved: ["معتمد", "navy"], published: ["منشور", "forest"], obsolete: ["ملغى/قديم", "muted"] });
export const IR_TYPE = o({ support: ["دعم"], procurement: ["شراء"], maintenance: ["صيانة"], hr: ["موارد بشرية"], it: ["تقنية"], facilities: ["مرافق"], information: ["معلومات"], other: ["أخرى", "muted"] });
export const IR_STATUS = o({ new: ["جديد", "warn"], accepted: ["مقبول", "navy"], in_progress: ["قيد المعالجة", "desert"], waiting: ["بانتظار", "warn"], completed: ["منجز", "forest"], rejected: ["مرفوض", "danger"], cancelled: ["ملغى", "muted"] });
export const FREQ = o({ daily: ["يومي"], weekly: ["أسبوعي"], monthly: ["شهري"], quarterly: ["ربع سنوي"], yearly: ["سنوي"] });
export const MEETING_TYPE = o({ weekly_ops: ["تشغيل أسبوعي"], project: ["مشروع"], course: ["كورس"], safety: ["سلامة"], development: ["تطوير"], management: ["إدارة"], other: ["أخرى", "muted"] });
export const MEETING_STATUS = o({ scheduled: ["مجدول", "navy"], held: ["انعقد", "forest"], cancelled: ["ملغى", "muted"] });
export const ACTION_STATUS = o({ open: ["مفتوح", "warn"], in_progress: ["قيد التنفيذ", "desert"], done: ["منجز", "forest"], cancelled: ["ملغى", "muted"] });
export const ISSUE_SEV = o({ low: ["منخفض", "muted"], medium: ["متوسط", "navy"], high: ["مرتفع", "warn"], critical: ["حرج", "danger"] });
export const ISSUE_CAT = o({ operations: ["تشغيلي"], resources: ["موارد"], client: ["العميل"], safety: ["سلامة"], finance: ["مالي"], schedule: ["الجدول"], technical: ["تقني"], other: ["أخرى", "muted"] });
export const ISSUE_STATUS = o({ open: ["مفتوح", "warn"], in_progress: ["قيد المعالجة", "desert"], escalated: ["مُصعَّد", "danger"], resolved: ["محلول", "forest"], closed: ["مغلق", "muted"] });
export const DECISION_TYPE = o({ operational: ["تشغيلي"], financial: ["مالي"], safety: ["سلامة"], strategic: ["استراتيجي"], program: ["برامج"], staffing: ["توظيف وتكليف"], other: ["أخرى", "muted"] });
export const DECISION_STATUS = o({ pending: ["بانتظار القرار", "warn"], approved: ["موافق", "forest"], rejected: ["مرفوض", "danger"], deferred: ["مؤجل", "desert"], cancelled: ["ملغى", "muted"] });
export const DECISION_REL = o({ none: ["عام", "muted"], project: ["مشروع"], course: ["كورس"], initiative: ["مبادرة تطوير"], meeting: ["اجتماع"], issue: ["عائق"] });
export const CR_STATUS = o({ draft: ["مسودة", "muted"], submitted: ["مقدم للاعتماد", "warn"], approved: ["معتمد", "forest"], rejected: ["مرفوض", "danger"], implemented: ["منفّذ", "navy"], cancelled: ["ملغى", "muted"] });
