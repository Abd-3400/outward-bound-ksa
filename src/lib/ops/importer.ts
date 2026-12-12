"use client";
/** Spreadsheet import: definitions, parsing (CSV / XLSX in the browser) and row validation. */
import { ACTIVE, ASSET_CAT, ASSET_STATUS, CONDITION, PERMIT, SITE_TYPE, SUPPLIER_CAT, SUPPLIER_STATUS } from "./labels";

type Opt = Record<string, { label: string }>;
export interface ImpCol { key: string; label: string; required?: boolean; type?: "text" | "number" | "int" | "date" | "email" | "bool"; options?: Opt; example?: string }
export interface ImpDef { key: string; title: string; table: string; perm: string[]; dupKey: string[]; softDelete?: boolean; cols: ImpCol[]; hint: string }

const ITEM_CAT: Opt = { individual: { label: "فردية" }, group: { label: "جماعية" }, consumable: { label: "مستهلكات" } };
const CLIENT_STATUS: Opt = { active: { label: "نشط" }, inactive: { label: "غير نشط" } };

export const IMPORTS: ImpDef[] = [
  { key: "clients", title: "العملاء", table: "clients", perm: ["clients.create"], dupKey: ["name"], softDelete: true, hint: "التكرار يُحدد باسم العميل",
    cols: [{ key: "name", label: "اسم العميل", required: true, example: "شركة المثال" }, { key: "contact_person", label: "جهة الاتصال", example: "أحمد علي" },
      { key: "email", label: "البريد", type: "email", example: "contact@example.com" }, { key: "phone", label: "الجوال", example: "0500000000" },
      { key: "address", label: "العنوان", example: "الرياض" }, { key: "status", label: "الحالة", options: CLIENT_STATUS, example: "نشط" }, { key: "notes", label: "ملاحظات" }] },
  { key: "suppliers", title: "الموردون", table: "suppliers", perm: ["suppliers.manage"], dupKey: ["name"], softDelete: true, hint: "التكرار يُحدد باسم المورد",
    cols: [{ key: "name", label: "اسم المورد", required: true, example: "مؤسسة النقل" }, { key: "category", label: "الفئة", required: true, options: SUPPLIER_CAT, example: "نقل" },
      { key: "contact_name", label: "جهة الاتصال" }, { key: "phone", label: "الجوال" }, { key: "email", label: "البريد", type: "email" },
      { key: "tax_number", label: "الرقم الضريبي" }, { key: "payment_terms", label: "شروط الدفع", example: "30 يوم" },
      { key: "status", label: "الحالة", options: SUPPLIER_STATUS, example: "نشط" }, { key: "notes", label: "ملاحظات" }] },
  { key: "sites", title: "المواقع", table: "sites", perm: ["sites.manage"], dupKey: ["name"], softDelete: true, hint: "التكرار يُحدد باسم الموقع",
    cols: [{ key: "name", label: "اسم الموقع", required: true, example: "وادي حنيفة" }, { key: "type", label: "النوع", required: true, options: SITE_TYPE, example: "خارجي" },
      { key: "address", label: "العنوان" }, { key: "latitude", label: "خط العرض", type: "number", example: "24.7" }, { key: "longitude", label: "خط الطول", type: "number", example: "46.6" },
      { key: "capacity", label: "الطاقة الاستيعابية", type: "int", example: "60" }, { key: "permits_status", label: "التصاريح", options: PERMIT, example: "لا يلزم" },
      { key: "access_notes", label: "ملاحظات الوصول" }, { key: "safety_notes", label: "ملاحظات السلامة" }, { key: "status", label: "الحالة", options: ACTIVE, example: "نشط" }] },
  { key: "assets", title: "الأصول", table: "assets", perm: ["assets.manage"], dupKey: ["serial_number"], softDelete: true, hint: "التكرار يُحدد بالرقم التسلسلي (الأصول بلا رقم تسلسلي تُضاف دائمًا)",
    cols: [{ key: "asset_name", label: "اسم الأصل", required: true, example: "حبل تسلق 50م" }, { key: "category", label: "الفئة", required: true, options: ASSET_CAT, example: "تسلق" },
      { key: "serial_number", label: "الرقم التسلسلي", example: "RP-0001" }, { key: "purchase_date", label: "تاريخ الشراء", type: "date", example: "2025-01-15" },
      { key: "purchase_cost", label: "تكلفة الشراء", type: "number", example: "850" }, { key: "condition", label: "الحالة الفنية", options: CONDITION, example: "جيد" },
      { key: "storage_location", label: "موقع التخزين" }, { key: "maintenance_interval_days", label: "فترة الصيانة (يوم)", type: "int", example: "180" },
      { key: "last_maintenance_date", label: "آخر صيانة", type: "date" }, { key: "status", label: "الحالة", options: ASSET_STATUS, example: "متاح" }, { key: "notes", label: "ملاحظات" }] },
  { key: "items", title: "أصناف المخزون", table: "items", perm: ["assets.manage"], dupKey: ["name_ar"], hint: "التكرار يُحدد بالاسم العربي",
    cols: [{ key: "name_ar", label: "اسم الصنف", required: true, example: "خوذة" }, { key: "name_en", label: "الاسم بالإنجليزية", example: "Helmet" },
      { key: "category", label: "الفئة", required: true, options: ITEM_CAT, example: "فردية" }, { key: "unit", label: "الوحدة", example: "قطعة" },
      { key: "total_stock", label: "المخزون", type: "int", example: "40" }, { key: "low_stock_threshold", label: "حد التنبيه", type: "int", example: "5" },
      { key: "storage_location", label: "موقع التخزين" }] },
];

/** Parse a CSV string (RFC 4180, quotes, CRLF, optional BOM). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = []; let cur = ""; let q = false;
  const s = text.replace(/^﻿/, "");
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === '"') { if (s[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; continue; }
    if (c === '"') q = true;
    else if (c === "," || c === ";" || c === "\t") { row.push(cur); cur = ""; }
    else if (c === "\n" || c === "\r") { if (c === "\r" && s[i + 1] === "\n") i++; row.push(cur); rows.push(row); row = []; cur = ""; }
    else cur += c;
  }
  if (cur || row.length) { row.push(cur); rows.push(row); }
  return rows.filter((r) => r.some((x) => x.trim() !== ""));
}

export async function parseFile(file: File): Promise<string[][]> {
  if (file.size > 5 * 1024 * 1024) throw new Error("الملف أكبر من 5 ميجابايت");
  if (/\.csv$/i.test(file.name) || file.type === "text/csv") return parseCsv(await file.text());
  if (!/\.xlsx$/i.test(file.name)) throw new Error("الصيغ المدعومة: xlsx و csv");
  const ExcelJS = (await import("exceljs/dist/exceljs.min.js")).default;
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(await file.arrayBuffer());
  const ws = wb.worksheets[0];
  if (!ws) throw new Error("لا توجد أوراق في الملف");
  const out: string[][] = [];
  ws.eachRow({ includeEmpty: false }, (r) => {
    const vals: string[] = [];
    for (let c = 1; c <= ws.columnCount; c++) {
      const v = r.getCell(c).value as unknown;
      let s = "";
      if (v instanceof Date) s = v.toISOString().slice(0, 10);
      else if (v && typeof v === "object") { const o = v as { text?: string; result?: unknown; richText?: { text: string }[] }; s = o.text ?? (o.richText ? o.richText.map((x) => x.text).join("") : o.result != null ? String(o.result) : ""); }
      else s = v == null ? "" : String(v);
      vals.push(s);
    }
    out.push(vals);
  });
  return out.filter((r) => r.some((x) => x.trim() !== ""));
}

export interface RowResult { n: number; data: Record<string, unknown>; errors: string[]; dup?: string | null }

const norm = (s: string) => s.trim().replace(/\s+/g, " ").replace(/\*$/, "").trim().toLowerCase();

/** Map header row → columns (by Arabic label or key), then validate and convert every data row. */
export function validate(def: ImpDef, rows: string[][]): { results: RowResult[]; unknown: string[]; missing: string[] } {
  const [head, ...body] = rows;
  const idx: Record<string, number> = {};
  const unknown: string[] = [];
  (head ?? []).forEach((h, i) => {
    const c = def.cols.find((x) => norm(x.label) === norm(h) || x.key === norm(h));
    if (c) idx[c.key] = i; else if (h.trim()) unknown.push(h);
  });
  const missing = def.cols.filter((c) => c.required && idx[c.key] == null).map((c) => c.label);
  const results = body.map((r, i) => {
    const data: Record<string, unknown> = {}; const errors: string[] = [];
    for (const c of def.cols) {
      if (idx[c.key] == null) continue;
      const raw = (r[idx[c.key]] ?? "").trim();
      if (!raw) { if (c.required) errors.push(`${c.label} مطلوب`); continue; }
      if (c.options) {
        const k = Object.entries(c.options).find(([key, o]) => key === raw || norm(o.label) === norm(raw))?.[0];
        if (!k) { errors.push(`${c.label}: قيمة غير معروفة «${raw}»`); continue; }
        data[c.key] = k; continue;
      }
      switch (c.type) {
        case "number": case "int": {
          const n = Number(raw.replace(/,/g, ""));
          if (!Number.isFinite(n) || (c.type === "int" && !Number.isInteger(n))) errors.push(`${c.label}: رقم غير صالح`); else data[c.key] = n; break;
        }
        case "date": {
          const m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(raw) ?? /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(raw);
          if (!m) { errors.push(`${c.label}: التاريخ بصيغة YYYY-MM-DD`); break; }
          const [y, mo, d] = m[1].length === 4 ? [m[1], m[2], m[3]] : [m[3], m[2], m[1]];
          const iso = `${y}-${mo.padStart(2, "0")}-${d.padStart(2, "0")}`;
          if (Number.isNaN(Date.parse(iso))) errors.push(`${c.label}: تاريخ غير صالح`); else data[c.key] = iso; break;
        }
        case "email": if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(raw)) errors.push(`${c.label}: بريد غير صالح`); else data[c.key] = raw.toLowerCase(); break;
        default: data[c.key] = raw.slice(0, 2000);
      }
    }
    return { n: i + 2, data, errors };
  });
  // duplicates inside the file itself
  const seen = new Map<string, number>();
  for (const r of results) {
    const k = def.dupKey.map((d) => String(r.data[d] ?? "").trim().toLowerCase()).join("|");
    if (!k.replace(/\|/g, "")) continue;
    if (seen.has(k)) r.errors.push(`مكرر في الملف (الصف ${seen.get(k)})`); else seen.set(k, r.n);
  }
  return { results, unknown, missing };
}

/** A CSV template (UTF-8 BOM) with the Arabic headers and one example row. */
export function templateCsv(def: ImpDef): string {
  const esc = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  return "﻿" + [def.cols.map((c) => esc(c.label + (c.required ? " *" : ""))).join(","), def.cols.map((c) => esc(c.example ?? "")).join(",")].join("\r\n");
}
export const optionsHelp = (def: ImpDef) => def.cols.filter((c) => c.options).map((c) => `${c.label}: ${Object.values(c.options!).map((o) => o.label).join("، ")}`);
