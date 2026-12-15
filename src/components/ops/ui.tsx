"use client";
import { useState, type ReactNode } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Search } from "lucide-react";
import { Badge, Modal } from "@/components/ui";
import type { Tone } from "@/lib/ops/labels";
import { PAGE_SIZE } from "@/lib/ops/data";

export function Pill<K extends string>({ map, value }: { map: Record<K, { label: string; tone: Tone }>; value: K | null | undefined }) {
  if (!value) return <span className="text-muted">—</span>;
  const m = map[value];
  return <Badge tone={m?.tone ?? "muted"}>{m?.label ?? value}</Badge>;
}

export function Crumbs({ items }: { items: { label: string; href?: string }[] }) {
  return (
    <nav aria-label="مسار التنقل" className="mb-2 flex flex-wrap items-center gap-1 text-xs text-muted">
      {items.map((it, i) => (
        <span key={i} className="flex items-center gap-1">
          {i > 0 && <ChevronLeft className="h-3 w-3" />}
          {it.href ? <Link className="hover:text-navy hover:underline" href={it.href}>{it.label}</Link> : <span className="text-ink">{it.label}</span>}
        </span>
      ))}
    </nav>
  );
}

export function Pager({ page, count, onPage, size = PAGE_SIZE }: { page: number; count: number | null; onPage: (p: number) => void; size?: number }) {
  if (count == null) return null;
  const pages = Math.max(1, Math.ceil(count / size));
  return (
    <div className="flex items-center justify-between gap-2 p-3 text-xs text-muted">
      <span>{count.toLocaleString("en")} سجل · صفحة {page + 1} من {pages}</span>
      <div className="flex gap-1">
        <button className="btn-ghost btn-sm" disabled={page === 0} onClick={() => onPage(page - 1)} aria-label="السابق"><ChevronRight className="h-4 w-4" /></button>
        <button className="btn-ghost btn-sm" disabled={page + 1 >= pages} onClick={() => onPage(page + 1)} aria-label="التالي"><ChevronLeft className="h-4 w-4" /></button>
      </div>
    </div>
  );
}

export function SearchBox({ value, onChange, placeholder = "بحث…" }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <div className="relative min-w-[200px] flex-1">
      <Search className="pointer-events-none absolute start-3 top-3.5 h-4 w-4 text-muted" />
      <input className="input ps-9" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
    </div>
  );
}

export function Tabs<K extends string>({ tabs, value, onChange }: { tabs: { key: K; label: string; count?: number }[]; value: K; onChange: (k: K) => void }) {
  return (
    <div role="tablist" data-tour="tabs" className="flex gap-1 overflow-x-auto border-b border-sand">
      {tabs.map((t) => (
        <button key={t.key} role="tab" aria-selected={value === t.key} onClick={() => onChange(t.key)}
          className={`whitespace-nowrap border-b-2 px-3 py-2 text-sm font-semibold transition-colors duration-150 ${value === t.key ? "border-navy text-navy" : "border-transparent text-muted hover:text-ink"}`}>
          {t.label}{t.count != null && <span className="ms-1 rounded-full bg-sand-light px-1.5 text-[11px]">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

export function Empty({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="card p-8 text-center">
      <div className="font-semibold">{title}</div>
      {hint && <p className="mt-1 text-sm text-muted">{hint}</p>}
      {action && <div className="mt-3 flex justify-center">{action}</div>}
    </div>
  );
}

export function Progress({ value }: { value: number }) {
  const v = Math.max(0, Math.min(100, Number(value) || 0));
  return (
    <div className="flex items-center gap-2" title={`${v}%`}>
      <div className="h-2 flex-1 rounded-full bg-sand-light"><div className={`h-2 rounded-full ${v >= 100 ? "bg-forest" : "bg-navy"}`} style={{ width: `${v}%` }} /></div>
      <span className="w-10 text-end text-xs tabular-nums">{v}%</span>
    </div>
  );
}

/** A button that asks before a sensitive action. */
export function Confirm({ label, message, onConfirm, className = "btn-ghost btn-sm", children }: { label: string; message: string; onConfirm: () => Promise<void> | void; className?: string; children?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>{children ?? label}</button>
      <Modal open={open} onClose={() => setOpen(false)} title={label}
        footer={<><button className="btn-primary flex-1" disabled={busy} onClick={async () => { setBusy(true); try { await onConfirm(); setOpen(false); } finally { setBusy(false); } }}>{busy ? "جارٍ…" : "تأكيد"}</button><button className="btn-ghost" onClick={() => setOpen(false)}>إلغاء</button></>}>
        <p className="text-sm">{message}</p>
      </Modal>
    </>
  );
}

export function Kpi({ label, value, href, tone = "navy", hint }: { label: string; value: ReactNode; href?: string; tone?: Tone; hint?: string }) {
  const color = { navy: "text-navy", forest: "text-forest", desert: "text-desert", danger: "text-danger", muted: "text-muted", warn: "text-warn" }[tone];
  const body = (
    <>
      <div className={`whitespace-nowrap text-xl font-bold tabular-nums md:text-2xl ${color}`}>{value}</div>
      <div className="text-xs text-muted">{label}</div>
      {hint && <div className="mt-0.5 text-[11px] text-muted">{hint}</div>}
    </>
  );
  return href ? <Link href={href} className="card block p-4">{body}</Link> : <div className="card p-4">{body}</div>;
}

export const fmtD = (d: string | null | undefined) => (d ? new Date(d.length === 10 ? d + "T00:00:00" : d).toLocaleDateString("ar-SA-u-ca-gregory-nu-latn", { day: "numeric", month: "short", year: "numeric" }) : "—");
export const fmtDT = (d: string | null | undefined) => (d ? new Date(d).toLocaleString("ar-SA-u-ca-gregory-nu-latn", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "—");

/** Small helper for <select> of id/name lists with an empty option. */
export interface PickOption { id: string; label: string; group?: string }
export function Pick({ value, onChange, options, empty = "—", className = "input" }: { value: string | null | undefined; onChange: (v: string | null) => void; options: PickOption[]; empty?: string; className?: string }) {
  // consecutive options sharing a `group` render inside one <optgroup>
  const blocks: { group?: string; items: PickOption[] }[] = [];
  for (const o of options) {
    const last = blocks[blocks.length - 1];
    if (last && last.group === o.group) last.items.push(o); else blocks.push({ group: o.group, items: [o] });
  }
  const opt = (o: PickOption) => <option key={o.id} value={o.id}>{o.label}</option>;
  return (
    <select className={className} value={value ?? ""} onChange={(e) => onChange(e.target.value || null)}>
      <option value="">{empty}</option>
      {blocks.map((b, i) => (b.group ? <optgroup key={b.group + i} label={b.group}>{b.items.map(opt)}</optgroup> : b.items.map(opt)))}
    </select>
  );
}
