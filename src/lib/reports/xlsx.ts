import "server-only";
import ExcelJS from "exceljs";
import type { ReportDoc } from "./doc";
import { generatedLabel } from "./build";

const NAVY = "FF054B70";
const sheetName = (s: string, used: Set<string>) => {
  let n = s.replace(/[\\/*?:[\]]/g, " ").slice(0, 31).trim() || "ورقة";
  let i = 2;
  while (used.has(n)) n = `${n.slice(0, 28)} ${i++}`;
  used.add(n);
  return n;
};

/** Excel workbook: Arabic headers, right-to-left sheets, one sheet per section, filters on. */
export async function renderXlsx(d: ReportDoc): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Outward Bound Saudi Arabia";
  wb.created = d.generatedAt;
  wb.title = d.title;
  const used = new Set<string>();

  // Summary sheet: title, filters, KPIs
  const sum = wb.addWorksheet(sheetName("الملخص", used), { views: [{ rightToLeft: true }] });
  sum.columns = [{ width: 34 }, { width: 26 }, { width: 30 }];
  sum.addRow([d.title]).font = { bold: true, size: 16, color: { argb: NAVY } };
  if (d.subtitle) sum.addRow([d.subtitle]).font = { size: 12 };
  sum.addRow([`تاريخ الإنشاء: ${generatedLabel(d.generatedAt)}`]).font = { color: { argb: "FF516069" } };
  sum.addRow([`عوامل التصفية: ${d.filters.join(" · ")}`]).font = { color: { argb: "FF516069" } };
  sum.addRow([]);
  for (const s of d.sections) {
    if (s.kind !== "kpis") continue;
    const h = sum.addRow(["المؤشر", "القيمة", "ملاحظة"]);
    h.eachCell((c) => { c.font = { bold: true, color: { argb: "FFFFFFFF" } }; c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: NAVY } }; });
    for (const k of s.items) sum.addRow([k.label, k.value, k.hint ?? ""]);
    sum.addRow([]);
  }

  for (const s of d.sections) {
    if (s.kind === "chart") {
      // Charts become a small data table so the numbers are still available for analysis.
      const ws = wb.addWorksheet(sheetName(`بيانات ${s.title}`, used), { views: [{ rightToLeft: true, state: "frozen", ySplit: 1 }] });
      ws.columns = [{ header: "البند", key: "label", width: 28 }, ...s.chart.series.map((x, i) => ({ header: x.name, key: `s${i}`, width: 16 }))];
      s.chart.labels.forEach((l, i) => ws.addRow({ label: l, ...Object.fromEntries(s.chart.series.map((x, j) => [`s${j}`, x.values[i]])) }));
      styleHeader(ws, s.chart.series.length + 1);
      continue;
    }
    if (s.kind !== "table") continue;
    const ws = wb.addWorksheet(sheetName(s.sheet ?? s.title, used), { views: [{ rightToLeft: true, state: "frozen", ySplit: 1 }] });
    ws.columns = s.columns.map((c) => ({ header: c.label, key: c.key, width: c.width ?? Math.max(10, c.label.length + 4) }));
    for (const r of s.rows) ws.addRow(Object.fromEntries(s.columns.map((c) => [c.key, r[c.key] ?? null])));
    styleHeader(ws, s.columns.length);
    s.columns.forEach((c, i) => { if (c.num) ws.getColumn(i + 1).alignment = { horizontal: "center" }; else ws.getColumn(i + 1).alignment = { wrapText: true, vertical: "top" }; });
  }
  return Buffer.from(await wb.xlsx.writeBuffer());
}

function styleHeader(ws: ExcelJS.Worksheet, n: number) {
  const h = ws.getRow(1);
  h.height = 22;
  h.eachCell((c) => {
    c.font = { bold: true, color: { argb: "FFFFFFFF" } };
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: NAVY } };
    c.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
  });
  if (ws.rowCount > 0) ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: Math.max(1, ws.rowCount), column: n } };
}
