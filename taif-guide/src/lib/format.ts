export const parseTime = (s: string) => { const [h, m] = s.split(":").map(Number); return h * 60 + m; };
export function formatTime(min: number) {
  const m = ((min % 1440) + 1440) % 1440, h = Math.floor(m / 60);
  return `${h % 12 || 12}:${String(m % 60).padStart(2, "0")} ${h < 12 ? "ص" : "م"}`;
}
/** oblique: صيغة النصب والجر (ساعتين) بدل الرفع (ساعتان). */
export function formatDuration(min: number, oblique = false) {
  const h = Math.floor(min / 60), m = Math.round(min % 60);
  const hs = h === 0 ? "" : h === 1 ? "ساعة" : h === 2 ? oblique ? "ساعتين" : "ساعتان" : h <= 10 ? `${h} ساعات` : `${h} ساعة`;
  const ms = m === 0 ? "" : `${m}\u00a0د`;
  return [hs, ms].filter(Boolean).join(" و") || "0 د";
}
export const formatMoney = (n: number) => (n === 0 ? "مجاني" : `${n} ريال`);
export const riyal = (n: number) => `${n} ريال`;
export const countStops = (n: number, oblique = false) => (n === 1 ? "محطة واحدة" : n === 2 ? oblique ? "محطتين" : "محطتان" : `${n} محطات`);
export const formatHours = (h: { open: string; close: string }) =>
  h.open === h.close ? "على مدار اليوم" : `${formatTime(parseTime(h.open))} – ${formatTime(parseTime(h.close))}`;
/** يوحّد الأرقام والهمزات والتشكيل للمطابقة النصية. */
export const normalizeAr = (s: string) =>
  s.toLowerCase()
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/[\u064B-\u065F\u0670\u0640]/g, "")
    .replace(/[أإآٱ]/g, "ا").replace(/ى/g, "ي").replace(/ة/g, "ه").replace(/ؤ/g, "و").replace(/ئ/g, "ي")
    .replace(/[^\p{L}\p{N}\s]/gu, " ").replace(/\s+/g, " ").trim();
