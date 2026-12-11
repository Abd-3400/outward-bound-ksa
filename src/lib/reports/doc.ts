/** A report as structured data; rendered to PDF (Chromium) and Excel (exceljs) from the same source. */
export interface Kpi { label: string; value: string; hint?: string }
export interface Column { key: string; label: string; num?: boolean; width?: number }
export type Cell = string | number | null;
export interface Chart {
  type: "bar" | "line";
  labels: string[];
  series: { name: string; values: number[]; color?: string }[];
  max?: number;
  unit?: string;
}
export type Section =
  | { kind: "kpis"; title: string; items: Kpi[] }
  | { kind: "table"; title: string; sheet?: string; columns: Column[]; rows: Record<string, Cell>[]; empty?: string }
  | { kind: "chart"; title: string; chart: Chart }
  | { kind: "text"; title: string; text: string };

export interface ReportDoc {
  key: string;
  title: string;
  subtitle?: string;
  filters: string[];
  generatedAt: Date;
  sections: Section[];
}

export interface Filters { from?: string; to?: string; course?: string; trainer?: string; team?: number }

export const REPORTS: { key: string; title: string; hint: string; roles: ("admin" | "coordinator")[] }[] = [
  { key: "journey", title: "تقرير رحلة المشاركين", hint: "الحالة في كل مرحلة، نسبة التأكيد، أسباب الاعتذار، زمن الرد، الاتصالات والحضور", roles: ["admin", "coordinator"] },
  { key: "attendance", title: "تقرير الحضور", hint: "الحاضرون والغائبون لكل دورة وفترة، بالأسماء", roles: ["admin", "coordinator"] },
  { key: "comms", title: "سجل التواصل", hint: "كل رسالة واتصال لكل مشارك: الوقت، القناة، المحتوى، النتيجة", roles: ["admin", "coordinator"] },
  { key: "feedback", title: "تقرير التقييم", hint: "متوسط كل سؤال، التعليقات، والمقارنة بين الدورات", roles: ["admin", "coordinator"] },
  { key: "overview", title: "لوحة المؤشرات العامة", hint: "الحضور الشهري، اتجاه الغياب، أكثر الأسئلة، رضا المشاركين، المهام المنجزة", roles: ["admin"] },
  { key: "equipment", title: "تقرير المعدات", hint: "المصروف والمستلم والمرجع والمفقود والتالف لكل دورة", roles: ["admin"] },
  { key: "evaluation", title: "ملخص التقييم اليومي", hint: "متوسط المعايير الخمسة لكل مشارك وفريق", roles: ["admin"] },
];
