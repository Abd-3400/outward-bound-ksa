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
