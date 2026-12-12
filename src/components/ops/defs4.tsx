"use client";
/** Field and column definitions shared by the course tabs and the standalone registers (Phase 4). */
import Link from "next/link";
import type { ColDef, FieldDef, Row } from "./Registry";
import { pill, txt } from "./Registry";
import { fmtD, fmtDT } from "./ui";
import {
  ASSET_CAT, ASSET_STATUS, CA_SOURCE, CA_STATUS, CONDITION, LESSON_CAT, LESSON_STATUS, LIKERT5, LOG_CAT, LOG_STATUS, MAINT_STATUS, MAINT_TYPE,
  PERMIT, QC_RESULT, QC_TYPE, RISK_LEVEL, RISK_STATUS, SITE_TYPE, SUPPLIER_CAT, SUPPLIER_STATUS, ACTIVE, money, todayRiyadh,
} from "@/lib/ops/labels";

const late = (d: unknown, done: boolean) => !!d && !done && String(d) < todayRiyadh();
const due = (r: Row, doneKeys: string[], key = "due_date") => <span className={late(r[key], doneKeys.includes(String(r.status))) ? "font-bold text-danger" : ""}>{fmtD(r[key] as string)}</span>;
export const courseRef = { table: "courses", label: "course_code,name", notDeleted: true, order: "start_date" };
export const supplierRef = { table: "suppliers", label: "name", notDeleted: true, eq: { status: "active" } };
export const siteRef = { table: "sites", label: "name", notDeleted: true };

// ------------------------------------------------------------------ suppliers / sites
export const SUPPLIER_FIELDS: FieldDef[] = [
  { key: "name", label: "اسم المورد", type: "text", required: true },
  { key: "category", label: "الفئة", type: "select", options: SUPPLIER_CAT, required: true },
  { key: "contact_name", label: "جهة الاتصال", type: "text" }, { key: "phone", label: "الجوال", type: "text" },
  { key: "email", label: "البريد", type: "text" }, { key: "tax_number", label: "الرقم الضريبي", type: "text" },
  { key: "payment_terms", label: "شروط الدفع", type: "text" }, { key: "status", label: "الحالة", type: "select", options: SUPPLIER_STATUS, required: true },
  { key: "notes", label: "ملاحظات", type: "textarea" },
];
export const SUPPLIER_COLS: ColDef[] = [
  { label: "المورد", render: (r) => <><div className="font-semibold">{String(r.name)}</div><div className="text-xs text-muted">{String(r.supplier_code ?? "")}</div></> },
  { label: "الفئة", render: (r) => pill(SUPPLIER_CAT, r.category) },
  { label: "التواصل", render: (r) => txt([r.contact_name, r.phone, r.email].filter(Boolean).join(" · ")) },
  { label: "الرقم الضريبي", render: (r) => txt(r.tax_number) },
  { label: "الحالة", render: (r) => pill(SUPPLIER_STATUS, r.status) },
];
export const SITE_FIELDS: FieldDef[] = [
  { key: "name", label: "اسم الموقع", type: "text", required: true }, { key: "type", label: "النوع", type: "select", options: SITE_TYPE, required: true },
  { key: "address", label: "العنوان", type: "text", full: true },
  { key: "latitude", label: "خط العرض", type: "number", min: -90, max: 90 }, { key: "longitude", label: "خط الطول", type: "number", min: -180, max: 180 },
  { key: "capacity", label: "الطاقة الاستيعابية", type: "number", min: 0 }, { key: "permits_status", label: "التصاريح", type: "select", options: PERMIT, required: true },
  { key: "access_notes", label: "ملاحظات الوصول", type: "textarea" }, { key: "safety_notes", label: "ملاحظات السلامة", type: "textarea" },
  { key: "status", label: "الحالة", type: "select", options: ACTIVE, required: true },
];
export const SITE_COLS: ColDef[] = [
  { label: "الموقع", render: (r) => <><div className="font-semibold">{String(r.name)}</div><div className="text-xs text-muted">{String(r.site_code ?? "")} · {String(r.address ?? "")}</div></> },
  { label: "النوع", render: (r) => pill(SITE_TYPE, r.type) },
  { label: "الطاقة", render: (r) => txt(r.capacity) },
  { label: "التصاريح", render: (r) => pill(PERMIT, r.permits_status) },
  { label: "الإحداثيات", render: (r) => r.latitude ? <a className="text-navy underline" target="_blank" rel="noreferrer" href={`https://maps.google.com/?q=${r.latitude},${r.longitude}`}>خريطة</a> : txt(null) },
  { label: "الحالة", render: (r) => pill(ACTIVE, r.status) },
];

// ------------------------------------------------------------------ logistics
export const LOG_FIELDS: FieldDef[] = [
  { key: "category", label: "الفئة", type: "select", options: LOG_CAT, required: true },
  { key: "status", label: "الحالة", type: "select", options: LOG_STATUS, required: true },
  { key: "description", label: "الوصف", type: "textarea", required: true },
  { key: "quantity", label: "الكمية", type: "number", min: 0 }, { key: "unit", label: "الوحدة", type: "text", placeholder: "حافلة، غرفة، وجبة…" },
  { key: "supplier_id", label: "المورد", type: "ref", ref: supplierRef },
  { key: "due_date", label: "الاستحقاق", type: "date" },
  { key: "responsible_department_id", label: "القسم المسؤول", type: "dept" }, { key: "responsible_role_id", label: "المسمى المسؤول", type: "title" },
  { key: "responsible_user_id", label: "الشخص المسؤول", type: "person" },
  { key: "estimated_cost", label: "التكلفة التقديرية (ر.س)", type: "money", min: 0 }, { key: "actual_cost", label: "التكلفة الفعلية (ر.س)", type: "money", min: 0 },
  { key: "notes", label: "ملاحظات", type: "textarea" },
];
export const LOG_COLS: ColDef[] = [
  { label: "المتطلب", render: (r) => <><div className="font-semibold">{String(r.description)}</div><div className="text-xs text-muted">{r.quantity != null ? `${r.quantity} ${r.unit ?? ""}` : ""}</div></> },
  { label: "الفئة", render: (r) => pill(LOG_CAT, r.category) },
  { label: "المورد", render: (r, x) => x.ref("supplier_id", r.supplier_id) },
  { label: "المسؤول", render: (r, x) => <span className="text-xs">{[r.responsible_department_id && x.dept(r.responsible_department_id), r.responsible_role_id && x.title(r.responsible_role_id), r.responsible_user_id && x.person(r.responsible_user_id)].filter(Boolean).join(" · ") || "—"}</span> },
  { label: "الاستحقاق", render: (r) => due(r, ["confirmed", "delivered", "cancelled"]) },
  { label: "التكلفة", render: (r) => <span className="text-xs">{money(r.estimated_cost as number)}{r.actual_cost != null ? ` / فعلي ${money(r.actual_cost as number)}` : ""}</span> },
  { label: "الحالة", render: (r) => pill(LOG_STATUS, r.status) },
];

// ------------------------------------------------------------------ assets / inventory / maintenance
export const ASSET_FIELDS: FieldDef[] = [
  { key: "asset_name", label: "اسم الأصل", type: "text", required: true }, { key: "category", label: "الفئة", type: "select", options: ASSET_CAT, required: true },
  { key: "serial_number", label: "الرقم التسلسلي", type: "text" }, { key: "item_id", label: "صنف الكتالوج (اختياري)", type: "ref", ref: { table: "items", label: "name_ar" } },
  { key: "purchase_date", label: "تاريخ الشراء", type: "date" }, { key: "purchase_cost", label: "تكلفة الشراء (ر.س)", type: "money", min: 0 },
  { key: "condition", label: "الحالة الفنية", type: "select", options: CONDITION, required: true }, { key: "status", label: "الوضع", type: "select", options: ASSET_STATUS, required: true },
  { key: "storage_location", label: "مكان التخزين", type: "text" }, { key: "maintenance_interval_days", label: "دورة الصيانة (أيام)", type: "number", min: 1 },
  { key: "last_maintenance_date", label: "آخر صيانة", type: "date" }, { key: "notes", label: "ملاحظات", type: "textarea" },
];
export const ASSET_COLS: ColDef[] = [
  { label: "الأصل", render: (r) => <><div className="font-semibold">{String(r.asset_name)}</div><div className="text-xs text-muted">{String(r.asset_code ?? "")}{r.serial_number ? ` · ${r.serial_number}` : ""}</div></> },
  { label: "الفئة", render: (r) => pill(ASSET_CAT, r.category) },
  { label: "الحالة الفنية", render: (r) => pill(CONDITION, r.condition) },
  { label: "الوضع", render: (r) => pill(ASSET_STATUS, r.status) },
  { label: "التخزين", render: (r) => txt(r.storage_location) },
  { label: "الصيانة القادمة", render: (r) => <span className={r.maintenance_overdue ? "font-bold text-danger" : ""}>{fmtD(r.next_maintenance_due as string)}</span> },
];
export const ITEM_FIELDS: FieldDef[] = [
  { key: "name_ar", label: "اسم الصنف", type: "text", required: true }, { key: "name_en", label: "الاسم بالإنجليزية", type: "text" },
  { key: "category", label: "النوع", type: "select", required: true, options: { individual: { label: "فردي" }, group: { label: "جماعي" }, consumable: { label: "مستهلك" } } },
  { key: "unit", label: "الوحدة", type: "text", required: true }, { key: "total_stock", label: "الكمية المتوفرة", type: "number", min: 0, required: true },
  { key: "low_stock_threshold", label: "حد إعادة الطلب", type: "number", min: 0, required: true }, { key: "storage_location", label: "مكان التخزين", type: "text" },
  { key: "active", label: "نشط", type: "bool" },
];
export const ITEM_COLS: ColDef[] = [
  { label: "الصنف", render: (r) => <><div className="font-semibold">{String(r.name_ar)}</div><div className="text-xs text-muted">{String(r.item_code ?? "")}</div></> },
  { label: "النوع", render: (r) => txt({ individual: "فردي", group: "جماعي", consumable: "مستهلك" }[String(r.category)]) },
  { label: "المتوفر", render: (r) => <span className={Number(r.total_stock) <= Number(r.low_stock_threshold) ? "font-bold text-danger" : ""}>{String(r.total_stock)} {String(r.unit ?? "")}</span> },
  { label: "حد إعادة الطلب", render: (r) => txt(r.low_stock_threshold) },
  { label: "التخزين", render: (r) => txt(r.storage_location) },
  { label: "الحالة", render: (r) => pill(ACTIVE, r.active ? "active" : "inactive") },
];
export const MAINT_FIELDS: FieldDef[] = [
  { key: "asset_id", label: "الأصل", type: "ref", required: true, lockOnEdit: true, ref: { table: "assets", label: "asset_code,asset_name", notDeleted: true, order: "asset_code" } },
  { key: "maintenance_type", label: "النوع", type: "select", options: MAINT_TYPE, required: true },
  { key: "status", label: "الحالة", type: "select", options: MAINT_STATUS, required: true },
  { key: "scheduled_date", label: "الموعد", type: "date" }, { key: "completed_date", label: "تاريخ الإنجاز", type: "date" },
  { key: "cost", label: "التكلفة (ر.س)", type: "money", min: 0 }, { key: "supplier_id", label: "المورد", type: "ref", ref: supplierRef },
  { key: "description", label: "الوصف", type: "textarea" },
];
export const MAINT_COLS: ColDef[] = [
  { label: "الأصل", render: (r, x) => x.ref("asset_id", r.asset_id) },
  { label: "النوع", render: (r) => pill(MAINT_TYPE, r.maintenance_type) },
  { label: "الوصف", render: (r) => txt(r.description, "text-xs") },
  { label: "الموعد", render: (r) => due(r, ["completed", "cancelled"], "scheduled_date") },
  { label: "الإنجاز", render: (r) => fmtD(r.completed_date as string) },
  { label: "التكلفة", render: (r) => money(r.cost as number) },
  { label: "الحالة", render: (r) => pill(MAINT_STATUS, r.status) },
];

// ------------------------------------------------------------------ safety
export const RISK_FIELDS: FieldDef[] = [
  { key: "course_id", label: "الكورس", type: "ref", ref: courseRef, lockOnEdit: true },
  { key: "site_id", label: "الموقع", type: "ref", ref: siteRef },
  { key: "activity_name", label: "النشاط", type: "text", required: true }, { key: "risk_category", label: "الفئة", type: "ref", ref: { table: "risk_categories", label: "name_ar", select: "id:code,name_ar", order: "sort_order" } },
  { key: "hazard", label: "الخطر", type: "textarea", required: true },
  { key: "likelihood", label: "الاحتمالية (1-5)", type: "select", options: LIKERT5, required: true }, { key: "severity", label: "الشدة (1-5)", type: "select", options: LIKERT5, required: true },
  { key: "control_measures", label: "إجراءات التحكم", type: "textarea" },
  { key: "residual_likelihood", label: "الاحتمالية بعد التحكم", type: "select", options: LIKERT5 }, { key: "residual_severity", label: "الشدة بعد التحكم", type: "select", options: LIKERT5 },
  { key: "responsible_role_id", label: "المسمى المسؤول", type: "title" }, { key: "responsible_user_id", label: "الشخص المسؤول", type: "person" },
  { key: "review_date", label: "تاريخ المراجعة", type: "date" },
  { key: "status", label: "الحالة", type: "select", options: RISK_STATUS, required: true, hint: "الاعتماد يتم بواسطة مسؤول سلامة غير معدّ التقييم" },
];
export const RISK_COLS: ColDef[] = [
  { label: "النشاط / الخطر", render: (r) => <><div className="font-semibold">{String(r.activity_name)}</div><div className="text-xs text-muted">{String(r.risk_code ?? "")} · {String(r.hazard)}</div></> },
  { label: "الكورس", render: (r) => r.course_id ? <Link className="text-xs text-navy hover:underline" href={`/ops/course?id=${r.course_id}`}>{String(r.course_code ?? "")} {String(r.course_name ?? "")}</Link> : txt(null) },
  { label: "الدرجة", render: (r) => <span className="whitespace-nowrap">{String(r.risk_score)} {pill(RISK_LEVEL, r.risk_level)}</span> },
  { label: "بعد التحكم", render: (r) => r.residual_score != null ? <span className="whitespace-nowrap">{String(r.residual_score)} {pill(RISK_LEVEL, r.residual_level)}</span> : txt(null) },
  { label: "المسؤول", render: (r, x) => <span className="text-xs">{r.responsible_user_id ? x.person(r.responsible_user_id) : x.title(r.responsible_role_id)}</span> },
  { label: "المراجعة", render: (r) => <span className={r.review_overdue ? "font-bold text-danger" : ""}>{fmtD(r.review_date as string)}</span> },
  { label: "الحالة", render: (r) => pill(RISK_STATUS, r.status) },
];
export const CA_FIELDS: FieldDef[] = [
  { key: "source_type", label: "المصدر", type: "select", options: CA_SOURCE, required: true, lockOnEdit: true },
  { key: "course_id", label: "الكورس", type: "ref", ref: courseRef, hide: (r) => r.source_type === "incident" },
  { key: "description", label: "الإجراء المطلوب", type: "textarea", required: true },
  { key: "owner_role_id", label: "المسمى المسؤول", type: "title" }, { key: "owner_user_id", label: "الشخص المسؤول", type: "person" },
  { key: "due_date", label: "الاستحقاق", type: "date" }, { key: "status", label: "الحالة", type: "select", options: CA_STATUS, required: true },
  { key: "completion_notes", label: "ملاحظات الإنجاز", type: "textarea" },
  { key: "effectiveness_check", label: "التحقق من الفعالية", type: "textarea", hint: "مطلوب عند تحويل الحالة إلى «تم التحقق»" },
];
export const CA_COLS: ColDef[] = [
  { label: "الإجراء", render: (r) => <><div className="font-semibold">{String(r.description)}</div><div className="text-xs text-muted">{String(r.action_code ?? "")}</div></> },
  { label: "المصدر", render: (r) => r.source_type === "incident" ? <Link className="text-xs text-navy hover:underline" href={`/ops/incident?id=${r.source_id}`}>حادث</Link> : pill(CA_SOURCE, r.source_type) },
  { label: "المسؤول", render: (r, x) => <span className="text-xs">{r.owner_user_id ? x.person(r.owner_user_id) : x.title(r.owner_role_id)}</span> },
  { label: "الاستحقاق", render: (r) => due(r, ["completed", "verified", "cancelled"]) },
  { label: "الحالة", render: (r) => pill(CA_STATUS, r.status) },
];
export const LESSON_FIELDS: FieldDef[] = [
  { key: "course_id", label: "الكورس", type: "ref", ref: courseRef, required: true, lockOnEdit: true },
  { key: "category", label: "المجال", type: "select", options: LESSON_CAT, required: true },
  { key: "observation", label: "الملاحظة", type: "textarea", required: true }, { key: "recommendation", label: "التوصية", type: "textarea" },
  { key: "status", label: "الحالة", type: "select", options: LESSON_STATUS, required: true },
];
export const LESSON_COLS: ColDef[] = [
  { label: "الملاحظة", render: (r) => <><div>{String(r.observation)}</div>{r.recommendation ? <div className="text-xs text-muted">التوصية: {String(r.recommendation)}</div> : null}</> },
  { label: "الكورس", render: (r, x) => <span className="text-xs">{x.ref("course_id", r.course_id)}</span> },
  { label: "المجال", render: (r) => pill(LESSON_CAT, r.category) },
  { label: "بواسطة", render: (r, x) => <span className="text-xs">{x.person(r.created_by)} · {fmtD(r.created_at as string)}</span> },
  { label: "الحالة", render: (r) => pill(LESSON_STATUS, r.status) },
];
export const QC_FIELDS: FieldDef[] = [
  { key: "course_id", label: "الكورس", type: "ref", ref: courseRef, required: true, lockOnEdit: true },
  { key: "check_type", label: "نوع الفحص", type: "select", options: QC_TYPE, required: true }, { key: "check_date", label: "التاريخ", type: "date", required: true },
  { key: "score", label: "الدرجة (0-100)", type: "number", min: 0, max: 100 }, { key: "result", label: "النتيجة", type: "select", options: QC_RESULT, required: true },
  { key: "findings", label: "الملاحظات", type: "textarea", hint: "مطلوبة إذا لم تكن النتيجة «مطابق»" },
];
export const QC_COLS: ColDef[] = [
  { label: "الفحص", render: (r) => pill(QC_TYPE, r.check_type) },
  { label: "الكورس", render: (r, x) => <span className="text-xs">{x.ref("course_id", r.course_id)}</span> },
  { label: "التاريخ", render: (r) => fmtD(r.check_date as string) },
  { label: "الدرجة", render: (r) => txt(r.score) },
  { label: "النتيجة", render: (r) => pill(QC_RESULT, r.result) },
  { label: "الملاحظات", render: (r) => txt(r.findings, "text-xs") },
  { label: "بواسطة", render: (r, x) => <span className="text-xs">{x.person(r.checked_by)}</span> },
];
export { fmtDT };
