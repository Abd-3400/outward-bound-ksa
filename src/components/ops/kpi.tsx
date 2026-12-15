"use client";
import Link from "next/link";

export type Status = "green" | "amber" | "red" | "none" | "measuring";
export interface KpiV { key?: string; label: string; value: number | null; target?: number; unit?: string; direction?: string; status: Status; hint?: string | null; href?: string | null; n?: number; min_n?: number }

export const TONE: Record<Status, { text: string; ring: string; bg: string; label: string }> = {
  green: { text: "text-forest", ring: "border-forest/40", bg: "bg-forest/10", label: "ضمن الهدف" },
  amber: { text: "text-warn", ring: "border-warn/50", bg: "bg-warn/10", label: "قريب من الهدف" },
  red: { text: "text-danger", ring: "border-danger/50", bg: "bg-danger/10", label: "تحت الهدف" },
  none: { text: "text-navy", ring: "border-sand", bg: "bg-sand-light", label: "لا توجد بيانات كافية" },
  measuring: { text: "text-muted", ring: "border-sand", bg: "bg-sand-light", label: "قيد القياس" },
};
export const fmtV = (v: number | null | undefined, unit = "") =>
  v == null ? "—" : unit === "%" ? `${Number(v).toLocaleString("en")}%` : unit === "/5" ? `${Number(v).toFixed(1)} / 5` : Number(v).toLocaleString("en");

export function MainKpi({ k }: { k: KpiV }) {
  const t = TONE[k.status];
  return (
    <section className={`card border-2 ${t.ring} p-5`}>
      <div className="text-xs font-semibold text-muted">المؤشر الأهم</div>
      <div className="mt-1 flex flex-wrap items-end gap-x-4 gap-y-1">
        <h2 className="text-lg font-bold text-navy">{k.label}</h2>
        <span className={`text-4xl font-bold tabular-nums ${t.text}`}>{fmtV(k.value, k.unit)}</span>
        {k.target != null && <span className="pb-1 text-sm text-muted">الهدف {k.direction === "lower" ? "≤" : "≥"} {fmtV(k.target, k.unit)}</span>}
        <span className={`mb-1 rounded-full px-2.5 py-0.5 text-xs font-semibold ${t.bg} ${t.text}`}>{t.label}{k.status === "measuring" && k.min_n ? ` — ${k.n ?? 0} من ${k.min_n}` : ""}</span>
      </div>
      {k.hint && <p className="mt-2 text-xs text-muted">{k.hint}</p>}
    </section>
  );
}

export function SmallKpi({ k }: { k: KpiV }) {
  const t = TONE[k.status];
  const body = (
    <>
      <div className={`text-2xl font-bold tabular-nums ${t.text}`}>{fmtV(k.value, k.unit)}</div>
      <div className="text-xs font-semibold">{k.label}</div>
      {k.target != null && <div className="text-[11px] text-muted">الهدف {k.direction === "lower" ? "≤" : "≥"} {fmtV(k.target, k.unit)}</div>}
      {k.status === "measuring" && <div className="text-[11px] font-semibold text-muted">قيد القياس: {k.n ?? 0} من {k.min_n} على الأقل</div>}
      {k.hint && <div className="mt-1 text-[11px] leading-snug text-muted">{k.hint}</div>}
    </>
  );
  const cls = `card block border ${t.ring} p-4`;
  return k.href ? <Link href={k.href} className={cls}>{body}</Link> : <div className={cls}>{body}</div>;
}

