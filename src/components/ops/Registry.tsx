"use client";
/**
 * Declarative register: a paged, searchable, filterable table backed by one Supabase table (or view),
 * with a generated create/edit form. Every write goes to the database, where RLS and triggers enforce
 * the business rules; errors are shown as returned (in Arabic).
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { sb } from "@/lib/supabase";
import { likeQ, range, useLoad, useOps } from "@/lib/ops/data";
import type { Tone } from "@/lib/ops/labels";
import { Field, Modal, useToast } from "@/components/ui";
import { Spinner } from "@/components/brand";
import { Confirm, Empty, Pager, Pick, Pill, SearchBox } from "./ui";
import { SavedViews } from "./SavedViews";

export type Opt = Record<string, { label: string; tone?: Tone }>;
export type Row = Record<string, unknown> & { id?: string };
export interface RefDef { table: string; label: string; select?: string; eq?: Record<string, string>; notDeleted?: boolean; order?: string }
export interface FieldDef {
  key: string; label: string;
  type: "text" | "textarea" | "number" | "money" | "date" | "datetime" | "bool" | "select" | "person" | "title" | "dept" | "ref";
  options?: Opt; ref?: RefDef; required?: boolean; hint?: string; full?: boolean; min?: number; max?: number;
  hide?: (r: Row) => boolean; lockOnEdit?: boolean; placeholder?: string;
}
export interface ColDef { label: string; render: (r: Row, x: Ctx) => ReactNode; className?: string }
export interface Ctx { ref: (key: string, id: unknown) => string; person: (id: unknown) => string; title: (id: unknown) => string; dept: (id: unknown) => string; reload: () => void }

export interface RegistryProps {
  title?: string; table: string; view?: string; select?: string;
  scope?: Record<string, string | null | undefined>;
  fields: FieldDef[]; columns: ColDef[];
  order?: { col: string; asc?: boolean; nullsFirst?: boolean }[];
  search?: string[]; statusKey?: string; statusMap?: Opt; extraFilter?: { key: string; label: string; options: Opt };
  canCreate?: boolean; canEdit?: boolean | ((r: Row) => boolean); canDelete?: boolean | ((r: Row) => boolean);
  softDelete?: boolean; defaults?: Row; addLabel?: string; empty?: string; emptyHint?: string;
  rowHref?: (r: Row) => string; actions?: (r: Row, x: Ctx) => ReactNode; headerExtra?: ReactNode; pageSize?: number;
  /** Return an error message to stop saving, or the payload to send. */
  prepare?: (payload: Row, editing: Row) => Row | string;
  onSaved?: (id: string | undefined) => void; deps?: unknown[];
  /** primary key column (default id) */
  idKey?: string;
  /** offer named, saveable filter sets (stored per user in saved_views) */
  savedViews?: boolean;
}

const val = (v: unknown) => (v == null ? "" : String(v));

export function useRefMaps(fields: FieldDef[]) {
  const defs = useMemo(() => fields.filter((f) => f.type === "ref" && f.ref).map((f) => [f.key, f.ref!] as const), [fields]);
  const [maps, setMaps] = useState<Record<string, { id: string; label: string }[]>>({});
  const sig = JSON.stringify(defs);
  useEffect(() => {
    let live = true;
    void Promise.all(defs.map(async ([k, r]) => {
      let q = sb().from(r.table).select(r.select ?? `id,${r.label}`);
      for (const [c, v] of Object.entries(r.eq ?? {})) q = q.eq(c, v);
      if (r.notDeleted) q = q.is("deleted_at", null);
      const { data } = await q.order(r.order ?? r.label).limit(1000);
      const rows = (data ?? []) as unknown as Row[];
      return [k, rows.map((x) => ({ id: String(x.id), label: r.label.split(",").map((c) => val(x[c.trim()])).filter(Boolean).join(" · ") }))] as const;
    })).then((all) => { if (live) setMaps(Object.fromEntries(all)); });
    return () => { live = false; };
  }, [sig]); // eslint-disable-line react-hooks/exhaustive-deps
  return maps;
}

export function FormFields({ fields, value, onChange, maps, editing }: { fields: FieldDef[]; value: Row; onChange: (r: Row) => void; maps: Record<string, { id: string; label: string }[]>; editing: boolean }) {
  const ops = useOps();
  const set = (k: string, v: unknown) => onChange({ ...value, [k]: v });
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {fields.filter((f) => !f.hide?.(value)).map((f) => {
        const v = value[f.key];
        const dis = !!(f.lockOnEdit && editing);
        const label = f.label + (f.required ? " *" : "");
        let input: ReactNode;
        switch (f.type) {
          case "textarea": input = <textarea className="input min-h-[80px]" disabled={dis} value={val(v)} placeholder={f.placeholder} onChange={(e) => set(f.key, e.target.value)} />; break;
          case "number": case "money":
            input = <input type="number" inputMode="decimal" step={f.type === "money" ? "0.01" : "1"} min={f.min} max={f.max} className="input" disabled={dis} value={val(v)} onChange={(e) => set(f.key, e.target.value)} />; break;
          case "date": input = <input type="date" className="input" disabled={dis} value={val(v).slice(0, 10)} onChange={(e) => set(f.key, e.target.value)} />; break;
          case "datetime": input = <input type="datetime-local" className="input" disabled={dis} value={v ? toLocal(String(v)) : ""} onChange={(e) => set(f.key, e.target.value ? new Date(e.target.value).toISOString() : "")} />; break;
          case "bool": input = <label className="flex items-center gap-2 py-2 text-sm"><input type="checkbox" disabled={dis} checked={!!v} onChange={(e) => set(f.key, e.target.checked)} /> نعم</label>; break;
          case "select": input = (
            <select className="input" disabled={dis} value={val(v)} onChange={(e) => set(f.key, e.target.value)}>
              {!f.required && <option value="">—</option>}
              {Object.entries(f.options ?? {}).map(([k, o]) => <option key={k} value={k}>{o.label}</option>)}
            </select>); break;
          case "person": input = <Pick value={val(v) || null} onChange={(x) => set(f.key, x)} options={ops.people.filter((p) => p.active).map((p) => ({ id: p.id, label: p.full_name }))} />; break;
          case "title": input = <Pick value={val(v) || null} onChange={(x) => set(f.key, x)} options={ops.titles.map((t) => ({ id: t.id, label: `${t.name_ar} · ${ops.dept(t.department_id)}` }))} />; break;
          case "dept": input = <Pick value={val(v) || null} onChange={(x) => set(f.key, x)} options={ops.departments.map((d) => ({ id: d.id, label: d.name_ar }))} />; break;
          case "ref": input = <Pick value={val(v) || null} onChange={(x) => set(f.key, x)} options={maps[f.key] ?? []} />; break;
          default: input = <input className="input" disabled={dis} value={val(v)} placeholder={f.placeholder} onChange={(e) => set(f.key, e.target.value)} />;
        }
        return <div key={f.key} className={f.full || f.type === "textarea" ? "sm:col-span-2" : ""}><Field label={label} hint={f.hint}>{input}</Field></div>;
      })}
    </div>
  );
}

function toLocal(iso: string) {
  const d = new Date(iso); const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** Turn form values into a DB payload (empty → null, numbers parsed). */
export function toPayload(fields: FieldDef[], r: Row): Row | string {
  const out: Row = {};
  for (const f of fields) {
    if (f.hide?.(r)) continue;
    let v = r[f.key];
    if (typeof v === "string") v = v.trim();
    if (v === "" || v === undefined) v = null;
    if (v != null && (f.type === "number" || f.type === "money")) {
      const n = Number(v);
      if (!Number.isFinite(n)) return `${f.label}: رقم غير صالح`;
      if (f.min != null && n < f.min) return `${f.label}: أقل من المسموح`;
      if (f.max != null && n > f.max) return `${f.label}: أكبر من المسموح`;
      v = f.type === "money" ? Math.round(n * 100) / 100 : n;
    }
    if (f.type === "bool") v = !!r[f.key];
    if (f.required && v == null) return `${f.label} مطلوب`;
    out[f.key] = v;
  }
  return out;
}

export function Registry(p: RegistryProps) {
  const ops = useOps();
  const toast = useToast();
  const [page, setPage] = useState(0);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [extra, setExtra] = useState("");
  const [edit, setEdit] = useState<Row | null>(null);
  const [busy, setBusy] = useState(false);
  const maps = useRefMaps(p.fields);
  const size = p.pageSize ?? 25;
  const ik = p.idKey ?? "id";
  const rid = (r: Row) => r[ik] as string;
  const scopeKey = JSON.stringify(p.scope ?? {});
  const list = useLoad<Row[]>(() => {
    let x = sb().from(p.view ?? p.table).select(p.select ?? "*", { count: "exact" });
    for (const [c, v] of Object.entries(p.scope ?? {})) x = v == null ? x.is(c, null) : x.eq(c, v);
    if (p.softDelete && !p.view) x = x.is("deleted_at", null);
    if (status && p.statusKey) x = x.eq(p.statusKey, status);
    if (extra && p.extraFilter) x = x.eq(p.extraFilter.key, extra);
    if (q.trim() && p.search?.length) x = x.or(p.search.map((c) => `${c}.ilike.${likeQ(q)}`).join(","));
    for (const o of p.order ?? [{ col: "created_at", asc: false }]) x = x.order(o.col, { ascending: o.asc ?? true, nullsFirst: o.nullsFirst ?? false });
    const [a, b] = range(page, size);
    return x.range(a, b) as unknown as PromiseLike<{ data: Row[] | null; error: { message: string } | null; count: number | null }>;
  }, [page, q, status, extra, scopeKey, ...(p.deps ?? [])]);

  const ctx: Ctx = {
    ref: (k, id) => (id ? maps[k]?.find((o) => o.id === id)?.label ?? "—" : "—"),
    person: (id) => ops.person(id as string), title: (id) => ops.title(id as string), dept: (id) => ops.dept(id as string),
    reload: () => void list.reload(),
  };
  const allowed = (v: boolean | ((r: Row) => boolean) | undefined, r: Row) => (typeof v === "function" ? v(r) : !!v);

  const save = async () => {
    if (!edit) return;
    const base = toPayload(p.fields, edit);
    if (typeof base === "string") return toast(base, "warn");
    const prepared = p.prepare ? p.prepare(base, edit) : base;
    if (typeof prepared === "string") return toast(prepared, "warn");
    const payload: Row = { ...prepared };
    if (edit.__orig == null) for (const [c, v] of Object.entries(p.scope ?? {})) if (v != null) payload[c] = v;
    setBusy(true);
    const isEdit = edit.__orig != null;
    const r = isEdit ? await sb().from(p.table).update(payload).eq(ik, edit.__orig as string).select(ik).maybeSingle()
                     : await sb().from(p.table).insert(payload).select(ik).maybeSingle();
    setBusy(false);
    if (r.error) return toast(r.error.message, "err");
    if (isEdit && !r.data) return toast("لم يُحفظ التعديل — ليست لديك صلاحية على هذا السجل", "err");
    setEdit(null); toast("تم الحفظ ✓"); void list.reload(); p.onSaved?.((r.data as Row | null)?.[ik] as string | undefined);
  };
  const remove = async (r: Row) => {
    const res = p.softDelete ? await sb().from(p.table).update({ deleted_at: new Date().toISOString() }).eq(ik, rid(r)).select(ik)
                             : await sb().from(p.table).delete().eq(ik, rid(r)).select(ik);
    if (res.error) return toast(res.error.message, "err");
    if (!res.data?.length) return toast("لم يُحذف — ليست لديك صلاحية", "err");
    toast("تم الحذف"); void list.reload();
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {p.title && <h3 className="font-bold text-navy">{p.title}</h3>}
        {p.search?.length ? <SearchBox value={q} onChange={(v) => { setQ(v); setPage(0); }} /> : null}
        {p.statusMap && p.statusKey && (
          <select aria-label="الحالة" className="input w-auto" value={status} onChange={(e) => { setStatus(e.target.value); setPage(0); }}>
            <option value="">كل الحالات</option>
            {Object.entries(p.statusMap).map(([k, o]) => <option key={k} value={k}>{o.label}</option>)}
          </select>
        )}
        {p.savedViews && <SavedViews page={p.table} value={{ q, status, extra }} onApply={(v) => { setQ(v.q); setStatus(v.status); setExtra(v.extra); setPage(0); }} />}
        {p.extraFilter && (
          <select aria-label={p.extraFilter.label} className="input w-auto" value={extra} onChange={(e) => { setExtra(e.target.value); setPage(0); }}>
            <option value="">{p.extraFilter.label}: الكل</option>
            {Object.entries(p.extraFilter.options).map(([k, o]) => <option key={k} value={k}>{o.label}</option>)}
          </select>
        )}
        {p.headerExtra}
        {p.canCreate && <button className="btn-primary btn-sm ms-auto" onClick={() => setEdit({ ...(p.defaults ?? {}) })}><Plus className="h-4 w-4" /> {p.addLabel ?? "إضافة"}</button>}
      </div>
      {list.error && <div className="card p-3 text-sm text-danger">{list.error}</div>}
      {!list.data ? (list.loading ? <Spinner /> : null) : !list.data.length ? <Empty title={p.empty ?? "لا توجد سجلات"} hint={p.emptyHint} /> : (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-sand-light/60 text-xs text-muted"><tr>{p.columns.map((c) => <th key={c.label} className="p-2 text-start font-semibold">{c.label}</th>)}<th className="p-2" /></tr></thead>
            <tbody className="divide-y divide-sand">
              {list.data.map((r) => (
                <tr key={String(rid(r))} className="align-top hover:bg-sand-light/30">
                  {p.columns.map((c, i) => (
                    <td key={c.label} className={`p-2 ${c.className ?? ""}`}>
                      {i === 0 && p.rowHref ? <Link className="font-semibold text-navy hover:underline" href={p.rowHref(r)}>{c.render(r, ctx)}</Link> : c.render(r, ctx)}
                    </td>
                  ))}
                  <td className="whitespace-nowrap p-2 text-end">
                    {p.actions?.(r, ctx)}
                    {allowed(p.canEdit, r) && <button className="btn-ghost btn-sm" onClick={() => setEdit({ ...r, __orig: rid(r) })}>تعديل</button>}
                    {allowed(p.canDelete, r) && <Confirm label="حذف" message="حذف هذا السجل؟" onConfirm={() => remove(r)} />}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pager page={page} count={list.count} onPage={setPage} size={size} />
        </div>
      )}
      <Modal open={!!edit} onClose={() => setEdit(null)}  title={edit?.__orig != null ? "تعديل" : p.addLabel ?? "إضافة"}
        footer={<><button className="btn-primary flex-1" disabled={busy} onClick={save}>{busy ? "جارٍ الحفظ…" : "حفظ"}</button><button className="btn-ghost" onClick={() => setEdit(null)}>إلغاء</button></>}>
        {edit && <FormFields fields={p.fields} value={edit} onChange={setEdit} maps={maps} editing={edit.__orig != null} />}
      </Modal>
    </div>
  );
}

/** Badge from an option map. */
export const pill = (map: Opt, v: unknown) => <Pill map={map as Record<string, { label: string; tone: Tone }>} value={(v as string) || null} />;
/** Plain text cell. */
export const txt = (v: unknown, cls = "") => <span className={cls}>{v == null || v === "" ? "—" : String(v)}</span>;
