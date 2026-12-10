export function fmtDate(d: string | Date | null | undefined, withTime = false) {
  if (!d) return "—";
  const date = typeof d === "string" ? new Date(d) : d;
  return date.toLocaleString("ar-SA-u-nu-latn-ca-gregory", {
    year: "numeric", month: "short", day: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
  });
}

export function addDays(iso: string, n: number) {
  const d = new Date(iso + "T00:00:00");
  d.setDate(d.getDate() + n);
  return d;
}

/** Which day of the course is today (1-based), or null if outside the course. */
export function currentCourseDay(start: string, days: number): number | null {
  const s = new Date(start + "T00:00:00").getTime();
  const diff = Math.floor((Date.now() - s) / 86400000) + 1;
  return diff >= 1 && diff <= days ? diff : null;
}

export function avg(nums: number[]) {
  const v = nums.filter((n) => typeof n === "number" && !Number.isNaN(n));
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 0;
}

export function siteUrl() {
  if (typeof window !== "undefined") return window.location.origin;
  return process.env.NEXT_PUBLIC_SITE_URL || "";
}

export function reportLink(token: string) {
  return `${siteUrl()}/r/${token}`;
}

/** Normalise a Saudi phone number for wa.me links (05xxxxxxxx → 9665xxxxxxxx). */
export function waPhone(phone: string | null | undefined) {
  if (!phone) return "";
  let p = phone.replace(/[^\d]/g, "");
  if (p.startsWith("00")) p = p.slice(2);
  if (p.startsWith("05")) p = "966" + p.slice(1);
  else if (p.startsWith("5") && p.length === 9) p = "966" + p;
  return p;
}
