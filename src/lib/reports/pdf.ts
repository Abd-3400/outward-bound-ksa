import "server-only";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Browser } from "puppeteer-core";
import type { Cell, ReportDoc, Section } from "./doc";
import { chartSvg } from "./charts";
import { generatedLabel } from "./build";

// The PDF has no emoji font (serverless Chromium has no system fonts), so emoji would print as empty boxes.
const EMOJI = /[\p{Extended_Pictographic}\u{FE0F}\u{200D}\u{1F1E6}-\u{1F1FF}]/gu;
const esc = (s: Cell | undefined) => String(s ?? "").replace(EMOJI, "").replace(/ {2,}/g, " ").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\n/g, "<br/>");

let assets: Promise<{ css: string; logo: string }> | null = null;
function loadAssets() {
  return (assets ??= (async () => {
    const font = async (f: string) => (await readFile(path.join(process.cwd(), "node_modules/@fontsource/almarai/files", f))).toString("base64");
    const faces = await Promise.all(
      [["arabic", 400], ["arabic", 700], ["arabic", 800], ["latin", 400], ["latin", 700]].map(async ([sub, w]) =>
        `@font-face{font-family:Almarai;font-weight:${w};font-style:normal;src:url(data:font/woff2;base64,${await font(`almarai-${sub}-${w}-normal.woff2`)}) format("woff2");}`),
    );
    const logo = (await readFile(path.join(process.cwd(), "public/brand/emblem.png"))).toString("base64");
    return { css: faces.join("\n"), logo };
  })());
}

function section(s: Section): string {
  switch (s.kind) {
    case "kpis":
      return `<section><h2>${esc(s.title)}</h2><div class="kpis">${s.items.map((k) => `<div class="kpi"><div class="v"><bdi dir="auto">${esc(k.value)}</bdi></div><div class="l">${esc(k.label)}</div>${k.hint ? `<div class="h">${esc(k.hint)}</div>` : ""}</div>`).join("")}</div></section>`;
    case "chart":
      return `<section class="chart"><h2>${esc(s.title)}</h2>${chartSvg(s.chart)}</section>`;
    case "text":
      return `<section><h2>${esc(s.title)}</h2><p>${esc(s.text)}</p></section>`;
    case "table":
      if (!s.rows.length) return `<section><h2>${esc(s.title)}</h2><p class="empty">${esc(s.empty ?? "لا توجد بيانات")}</p></section>`;
      return `<section><h2>${esc(s.title)} <small>(${s.rows.length})</small></h2><table><thead><tr>${s.columns.map((c) => `<th>${esc(c.label)}</th>`).join("")}</tr></thead><tbody>${s.rows
        .map((r) => `<tr>${s.columns.map((c) => `<td class="${c.num ? "num" : ""}">${esc(r[c.key] ?? "—")}</td>`).join("")}</tr>`)
        .join("")}</tbody></table></section>`;
  }
}

/** Consecutive charts sit two per row, so a page is not mostly one tall chart. */
function groupCharts(sections: Section[]): string {
  const out: string[] = [];
  for (let i = 0; i < sections.length; i++) {
    if (sections[i].kind === "chart" && sections[i + 1]?.kind === "chart") {
      out.push(`<div class="charts">${section(sections[i])}${section(sections[i + 1])}</div>`);
      i++;
    } else out.push(section(sections[i]));
  }
  return out.join("\n");
}

export async function reportHtml(d: ReportDoc) {
  const a = await loadAssets();
  return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${esc(d.title)}</title><style>
${a.css}
*{box-sizing:border-box} body{font-family:Almarai,sans-serif;color:#021E2E;margin:0;font-size:10.5px;line-height:1.55}
header{display:flex;align-items:center;gap:14px;background:#054B70;color:#fff;padding:16px 18px;border-radius:12px;margin-bottom:14px}
header img{width:54px;height:54px;background:#fff;border-radius:10px;padding:4px}
header .org{font-size:11px;color:#DDE1DF} header h1{margin:2px 0 0;font-size:20px;font-weight:800} header .sub{font-size:11.5px;color:#F3F5F4;margin-top:2px}
header .meta{margin-inline-start:auto;text-align:left;font-size:9.5px;color:#DDE1DF;direction:rtl}
.filters{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 12px} .filters span{background:#F3F5F4;border:1px solid #DDE1DF;border-radius:999px;padding:2px 10px;font-size:9.5px}
section{margin:0 0 14px;break-inside:auto} h2{font-size:13px;color:#054B70;margin:0 0 7px;padding-bottom:4px;border-bottom:2px solid #E3BC04;display:block;width:fit-content} h2{break-after:avoid} h2 small{color:#516069;font-weight:400;font-size:10px}
.kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:8px} .kpi{background:#F3F5F4;border-radius:10px;padding:8px 10px;border-inline-start:4px solid #3E7E2C}
.kpi .v{font-size:17px;font-weight:800;color:#054B70} .kpi .l{font-size:10px;color:#516069} .kpi .h{font-size:9px;color:#8A6F00}
.charts{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin:0 0 14px;break-inside:avoid} .charts .chart{margin:0}
.chart{break-inside:avoid;background:#fff;border:1px solid #DDE1DF;border-radius:10px;padding:10px 12px}
.legend{display:flex;gap:12px;font-size:9.5px;margin-top:4px} .legend i{display:inline-block;width:10px;height:10px;border-radius:2px;margin-inline-end:4px;vertical-align:middle}
table{width:100%;border-collapse:collapse;font-size:9.5px} thead{display:table-header-group} tr{break-inside:avoid}
th{background:#054B70;color:#fff;font-weight:700;padding:5px 6px;text-align:right} td{padding:4px 6px;border-bottom:1px solid #DDE1DF;vertical-align:top}
tbody tr:nth-child(even) td{background:#F7F9F8} td.num{text-align:center;direction:ltr;unicode-bidi:plaintext}
.empty{color:#516069;font-style:italic}
</style></head><body>
<header><img src="data:image/png;base64,${a.logo}" alt=""/><div><div class="org">أوتوورد باوند السعودية · منصة وطنية للتعلّم التجريبي</div><h1>${esc(d.title)}</h1>${d.subtitle ? `<div class="sub">${esc(d.subtitle)}</div>` : ""}</div>
<div class="meta">تاريخ الإنشاء<br/><b>${esc(generatedLabel(d.generatedAt))}</b></div></header>
<div class="filters">${d.filters.map((f) => `<span>${esc(f)}</span>`).join("")}</div>
${groupCharts(d.sections)}
</body></html>`;
}

let browserP: Promise<Browser> | null = null;
async function browser(): Promise<Browser> {
  if (browserP) {
    const b = await browserP.catch(() => null);
    if (b?.connected) return b;
  }
  browserP = (async () => {
    const puppeteer = (await import("puppeteer-core")).default;
    if (process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME) {
      const chromium = (await import("@sparticuz/chromium")).default;
      return puppeteer.launch({ args: await puppeteer.defaultArgs({ args: chromium.args, headless: "shell" }), executablePath: await chromium.executablePath(), headless: "shell" });
    }
    return puppeteer.launch({ executablePath: process.env.CHROME_PATH || "/opt/pw-browsers/chromium", headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
  })();
  return browserP;
}

/** Real PDF file: A4, RTL, embedded Arabic font, page numbers. Wide tables switch to landscape. */
export async function renderPdf(d: ReportDoc): Promise<Buffer> {
  const html = await reportHtml(d);
  const wide = d.sections.some((s) => s.kind === "table" && s.columns.length > 9);
  const b = await browser();
  const page = await b.newPage();
  try {
    await page.setContent(html, { waitUntil: "load" });
    await page.evaluate(() => document.fonts.ready);
    const pdf = await page.pdf({
      format: "A4", landscape: wide, printBackground: true,
      margin: { top: "12mm", bottom: "16mm", left: "10mm", right: "10mm" },
      displayHeaderFooter: true,
      headerTemplate: "<span></span>",
      footerTemplate: `<div style="width:100%;font-size:8px;color:#516069;padding:0 10mm;display:flex;justify-content:space-between;font-family:Arial,Helvetica,sans-serif"><span>Outward Bound Saudi Arabia</span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>`,
    });
    return Buffer.from(pdf);
  } finally {
    await page.close().catch(() => {});
  }
}
