import type { Season } from "./schema";

export const MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"];

export interface Harvest {
  months: number[];
  /** Who gave the date, and for where. */
  basis: string;
  url: string;
}

const MEWA = "https://www.mewa.gov.sa/ar/Documents/marketing/Harvestdatesfmostifruit.pdf";
const OKAZ = "https://www.okaz.com.sa/news/local/2202965";
const makkah = "جدول وزارة البيئة 2024 لمنطقة مكة المكرمة كلها";
const early = "ذكر مزارع لعكاظ أنه أول فواكه الصيف، والشهر تقدير منا";
const late = "ذكر مزارع لعكاظ أنه علامة نهاية الصيف، والشهر تقدير منا";

/** Approximate harvest months. A crop without a usable source is left out. */
export const HARVEST: Record<string, Harvest> = {
  "ورد طائفي": { months: [3, 4], basis: "TRT World (2024)", url: "https://www.trtworld.com/article/17632304" },
  عنب: { months: [6, 7], basis: makkah, url: MEWA },
  رمان: { months: [7, 8], basis: makkah, url: MEWA },
  تفاح: { months: [6, 7], basis: makkah, url: MEWA },
  "تين (حماط)": { months: [6, 7], basis: "جدول وزارة البيئة 2024 لمنطقة الباحة المجاورة، إذ لا يذكر منطقة مكة", url: MEWA },
  مشمش: { months: [6], basis: early, url: OKAZ },
  برقوق: { months: [6], basis: early, url: OKAZ },
  "تين شوكي (برشومي)": { months: [8], basis: late, url: OKAZ },
  توت: { months: [8], basis: late, url: OKAZ },
};

export type YearSeason = Exclude<Season, "any">;
export const SEASON_MONTHS: Record<YearSeason, number[]> = { spring: [3, 4, 5], summer: [6, 7, 8], autumn: [9, 10, 11], winter: [12, 1, 2] };

/** The owner's own months win over the published ones. */
export const harvestMonths = (crop: string, own: Record<string, number[]>): number[] => own[crop] ?? HARVEST[crop]?.months ?? [];

/** Crops harvested in at least one month of the season. */
export const cropsIn = (season: YearSeason, crops: string[], own: Record<string, number[]>) =>
  crops.filter((c) => harvestMonths(c, own).some((m) => SEASON_MONTHS[season].includes(m)));

/** "مارس وأبريل", "من أبريل إلى يونيو", or a plain list when months are apart. */
export function monthsText(months: number[]): string {
  const m = [...months].sort((a, b) => a - b);
  if (!m.length) return "";
  const name = (n: number) => MONTHS[n - 1];
  if (m.length > 2 && m.every((n, i) => i === 0 || n === m[i - 1] + 1)) return `من ${name(m[0])} إلى ${name(m.at(-1)!)}`;
  return m.map(name).join(" و");
}
