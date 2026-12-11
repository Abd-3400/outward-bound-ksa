import type { Chart } from "./doc";

const PALETTE = ["#054B70", "#3E7E2C", "#E3BC04", "#0A6890", "#8A6F00", "#516069", "#5FAB46"];
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

/** Inline SVG chart. Categories run right-to-left to match Arabic reading order. */
export function chartSvg(c: Chart, width = 680, height = 230): string {
  const padTop = 24, padBottom = 54, padSide = 36;
  const n = c.labels.length;
  if (!n) return `<p class="empty">لا توجد بيانات</p>`;
  const all = c.series.flatMap((s) => s.values);
  // "Nice" axis: 4 steps of 1/2/2.5/5 × 10^k, so counts never show ticks like 2.6 or 1.1.
  const raw = Math.max(1, ...all) * 1.1;
  const mag = 10 ** Math.floor(Math.log10(raw / 4));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((st) => st * 4 >= raw && (Number.isInteger(st) || !all.every(Number.isInteger))) ?? Math.ceil(raw / 4);
  const max = c.max ?? Math.max(4, step * 4);
  const plotW = width - padSide * 2;
  const plotH = height - padTop - padBottom;
  const slot = plotW / n;
  const x = (i: number) => width - padSide - slot * (i + 0.5); // RTL
  const y = (v: number) => padTop + plotH - (v / max) * plotH;
  const parts: string[] = [];
  const div = c.max && Number.isInteger(c.max) && c.max <= 10 ? c.max : 4;
  for (let g = 0; g <= div; g++) {
    const v = (max / div) * g;
    parts.push(`<line x1="${padSide}" x2="${width - padSide}" y1="${y(v)}" y2="${y(v)}" stroke="#DDE1DF" stroke-dasharray="${g ? "3 3" : "0"}"/>`);
    parts.push(`<text x="${padSide - 6}" y="${y(v) + 4}" font-size="10" fill="#516069" text-anchor="end">${fmt(v)}</text>`);
  }
  if (c.type === "bar") {
    const k = c.series.length;
    const bw = Math.min(46, (slot * 0.7) / k);
    c.series.forEach((s, si) => {
      s.values.forEach((v, i) => {
        const cx = x(i) + (si - (k - 1) / 2) * bw * -1;
        const color = s.color ?? PALETTE[si % PALETTE.length];
        parts.push(`<rect x="${cx - bw / 2 + 2}" y="${y(v)}" width="${bw - 4}" height="${Math.max(0, y(0) - y(v))}" rx="3" fill="${color}"/>`);
        parts.push(`<text x="${cx}" y="${y(v) - 5}" font-size="10" text-anchor="middle" fill="#021E2E">${fmt(v)}${c.unit ?? ""}</text>`);
      });
    });
  } else {
    c.series.forEach((s, si) => {
      const color = s.color ?? PALETTE[si % PALETTE.length];
      const pts = s.values.map((v, i) => `${x(i)},${y(v)}`).join(" ");
      parts.push(`<polyline points="${pts}" fill="none" stroke="${color}" stroke-width="2.5"/>`);
      s.values.forEach((v, i) => {
        parts.push(`<circle cx="${x(i)}" cy="${y(v)}" r="3.5" fill="#fff" stroke="${color}" stroke-width="2"/>`);
        parts.push(`<text x="${x(i)}" y="${y(v) - 8}" font-size="10" text-anchor="middle" fill="#021E2E">${fmt(v)}${c.unit ?? ""}</text>`);
      });
    });
  }
  c.labels.forEach((l, i) => {
    const label = l.length > 16 ? l.slice(0, 15) + "…" : l;
    parts.push(`<text x="${x(i)}" y="${height - padBottom + 16}" font-size="10.5" text-anchor="middle" fill="#021E2E" direction="rtl">${esc(label)}</text>`);
  });
  const legend = c.series.length > 1
    ? `<div class="legend">${c.series.map((s, si) => `<span><i style="background:${s.color ?? PALETTE[si % PALETTE.length]}"></i>${esc(s.name)}</span>`).join("")}</div>`
    : "";
  return `<svg viewBox="0 0 ${width} ${height}" width="100%" height="200" xmlns="http://www.w3.org/2000/svg" font-family="Almarai, sans-serif">${parts.join("")}</svg>${legend}`;
}
