"use client";
import { useMemo, useRef, useState } from "react";
import { Download, Upload } from "lucide-react";
import { sb } from "@/lib/supabase";
import { useOps } from "@/lib/ops/data";
import { useAuth } from "@/lib/auth";
import { IMPORTS, optionsHelp, parseFile, templateCsv, validate, type ImpDef, type RowResult } from "@/lib/ops/importer";
import { PageHeader, useToast } from "@/components/ui";
import { Empty, Kpi } from "@/components/ops/ui";

type Mode = "skip" | "update";
type Done = { inserted: number; updated: number; skipped: number; failed: number; errors: { row: number; error: string }[] };

/** Import from Excel/CSV: template → upload → preview with validation and duplicates → import → summary (logged). */
export default function ImportPage() {
  const ops = useOps();
  const toast = useToast();
  const { profile } = useAuth();
  const wh = profile?.role === "admin" || profile?.role === "warehouse";
  const allowed = IMPORTS.filter((d) => d.perm.some((p) => ops.can(p)) || (wh && ["assets", "items"].includes(d.key)));
  const [key, setKey] = useState(allowed[0]?.key ?? "clients");
  const def = (allowed.find((d) => d.key === key) ?? allowed[0]) as ImpDef | undefined;
  const [file, setFile] = useState<string>("");
  const [res, setRes] = useState<{ results: RowResult[]; unknown: string[]; missing: string[] } | null>(null);
  const [mode, setMode] = useState<Mode>("skip");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Done | null>(null);
  const inp = useRef<HTMLInputElement>(null);
  const stats = useMemo(() => {
    const r = res?.results ?? [];
    return { total: r.length, errors: r.filter((x) => x.errors.length).length, dups: r.filter((x) => !x.errors.length && x.dup).length, fresh: r.filter((x) => !x.errors.length && !x.dup).length };
  }, [res]);
  if (!def) return <Empty title="لا تملك صلاحية الاستيراد" hint="الاستيراد متاح لمن يملك صلاحية إدارة العملاء أو الموردين أو المواقع أو الأصول." />;

  const reset = () => { setRes(null); setDone(null); setFile(""); if (inp.current) inp.current.value = ""; };
  const tpl = () => {
    const url = URL.createObjectURL(new Blob([templateCsv(def)], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a"); a.href = url; a.download = `قالب-${def.title}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1500);
  };
  const load = async (f: File | undefined) => {
    if (!f) return;
    setDone(null); setBusy(true);
    try {
      const rows = await parseFile(f);
      if (rows.length < 2) throw new Error("الملف لا يحتوي على صفوف بيانات");
      if (rows.length > 2001) throw new Error("الحد الأقصى 2000 صف في الملف الواحد");
      const v = validate(def, rows);
      // duplicates against existing records
      const k0 = def.dupKey[0];
      let q = sb().from(def.table).select(`id,${def.dupKey.join(",")}`).limit(20000);
      if (def.softDelete) q = q.is("deleted_at", null);
      const { data, error } = await q;
      if (error) throw new Error(error.message);
      const existing = new Map((data as unknown as Record<string, unknown>[]).filter((r) => r[k0]).map((r) => [String(r[k0]).trim().toLowerCase(), String(r.id)]));
      for (const r of v.results) r.dup = r.data[k0] ? existing.get(String(r.data[k0]).trim().toLowerCase()) ?? null : null;
      setRes(v); setFile(f.name);
    } catch (e) { toast((e as Error).message, "err"); reset(); }
    setBusy(false);
  };
  const run = async () => {
    if (!res) return;
    setBusy(true);
    const out: Done = { inserted: 0, updated: 0, skipped: 0, failed: 0, errors: [] };
    const valid = res.results.filter((r) => !r.errors.length);
    out.failed = res.results.length - valid.length;
    for (const r of res.results) if (r.errors.length) out.errors.push({ row: r.n, error: r.errors.join("؛ ") });
    const fresh = valid.filter((r) => !r.dup);
    for (let i = 0; i < fresh.length; i += 100) {
      const chunk = fresh.slice(i, i + 100);
      const { data, error } = await sb().from(def.table).insert(chunk.map((r) => r.data)).select("id");
      if (!error) { out.inserted += data?.length ?? 0; continue; }
      for (const r of chunk) {   // isolate the failing rows
        const one = await sb().from(def.table).insert(r.data).select("id");
        if (one.error) { out.failed++; out.errors.push({ row: r.n, error: one.error.message }); } else out.inserted++;
      }
    }
    for (const r of valid.filter((x) => x.dup)) {
      if (mode === "skip") { out.skipped++; continue; }
      const { data, error } = await sb().from(def.table).update(r.data).eq("id", r.dup!).select("id");
      if (error || !data?.length) { out.failed++; out.errors.push({ row: r.n, error: error?.message ?? "ليست لديك صلاحية تعديل هذا السجل" }); } else out.updated++;
    }
    await sb().from("import_logs").insert({ entity: def.key, file_name: file, total_rows: res.results.length, inserted: out.inserted, updated: out.updated, skipped: out.skipped,
      failed: out.failed, duplicate_mode: mode, errors: out.errors.slice(0, 200), imported_by: profile?.id });
    setDone(out); setBusy(false);
    toast(`اكتمل الاستيراد: ${out.inserted} جديد، ${out.updated} محدّث`, out.failed ? "warn" : "ok");
  };
  return (
    <div className="space-y-4">
      <PageHeader title="استيراد البيانات" subtitle="من Excel أو CSV: نزّل القالب، املأه، ارفعه، راجع المعاينة ثم استورد" />
      <div className="card grid gap-3 p-4 md:grid-cols-[1fr_auto_auto]">
        <select aria-label="نوع البيانات" className="input" value={def.key} onChange={(e) => { setKey(e.target.value); reset(); }}>
          {allowed.map((d) => <option key={d.key} value={d.key}>{d.title}</option>)}
        </select>
        <button className="btn-ghost" onClick={tpl}><Download className="h-4 w-4" /> تنزيل القالب</button>
        <label className="btn-primary cursor-pointer"><Upload className="h-4 w-4" /> {busy && !res ? "جارٍ القراءة…" : "رفع ملف"}
          <input ref={inp} type="file" accept=".xlsx,.csv" aria-label="ملف الاستيراد" className="hidden" onChange={(e) => load(e.target.files?.[0])} /></label>
        <div className="text-xs text-muted md:col-span-3">
          <p>الأعمدة: {def.cols.map((c) => c.label + (c.required ? " *" : "")).join("، ")} · {def.hint}</p>
          {optionsHelp(def).map((h) => <p key={h}>{h}</p>)}
        </div>
      </div>
      {res && !done && (
        <div className="space-y-3">
          {!!res.missing.length && <div className="card border-danger p-3 text-sm text-danger">أعمدة إلزامية غير موجودة في الملف: {res.missing.join("، ")}</div>}
          {!!res.unknown.length && <div className="card p-3 text-sm text-warn">أعمدة غير معروفة ستُتجاهل: {res.unknown.join("، ")}</div>}
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <Kpi label="صفوف الملف" value={stats.total} /><Kpi label="جديدة" value={stats.fresh} tone="forest" />
            <Kpi label="موجودة مسبقًا" value={stats.dups} tone={stats.dups ? "warn" : "muted"} /><Kpi label="بها أخطاء" value={stats.errors} tone={stats.errors ? "danger" : "muted"} />
          </div>
          <div className="card flex flex-wrap items-center gap-3 p-3 text-sm">
            <span>السجلات الموجودة مسبقًا:</span>
            <label className="flex items-center gap-1"><input type="radio" name="mode" checked={mode === "skip"} onChange={() => setMode("skip")} /> تخطّيها</label>
            <label className="flex items-center gap-1"><input type="radio" name="mode" checked={mode === "update"} onChange={() => setMode("update")} /> تحديثها بقيم الملف</label>
            <button className="btn-primary ms-auto" disabled={busy || !!res.missing.length || stats.fresh + stats.dups === 0} onClick={run}>{busy ? "جارٍ الاستيراد…" : `استيراد ${stats.fresh + (mode === "update" ? stats.dups : 0)} صف`}</button>
            <button className="btn-ghost" onClick={reset}>إلغاء</button>
          </div>
          <div className="card overflow-x-auto p-0">
            <table className="w-full text-sm"><thead className="bg-sand-light text-xs text-muted"><tr><th className="px-3 py-2 text-start">الصف</th><th className="px-3 py-2 text-start">الحالة</th>
              {def.cols.map((c) => <th key={c.key} className="px-3 py-2 text-start">{c.label}</th>)}</tr></thead>
              <tbody className="divide-y divide-sand">{res.results.slice(0, 300).map((r) => (
                <tr key={r.n} className={r.errors.length ? "bg-danger/5" : r.dup ? "bg-warn/5" : ""}>
                  <td className="px-3 py-1.5">{r.n}</td>
                  <td className="px-3 py-1.5 text-xs">{r.errors.length ? <span className="text-danger">{r.errors.join("؛ ")}</span> : r.dup ? <span className="text-warn">موجود</span> : <span className="text-forest">جديد</span>}</td>
                  {def.cols.map((c) => <td key={c.key} className="px-3 py-1.5">{r.data[c.key] == null ? "" : c.options ? c.options[String(r.data[c.key])]?.label : String(r.data[c.key])}</td>)}
                </tr>
              ))}</tbody></table>
            {res.results.length > 300 && <p className="p-3 text-xs text-muted">تُعرض أول 300 صف من {res.results.length}.</p>}
          </div>
        </div>
      )}
      {done && (
        <div className="card space-y-2 p-4">
          <h3 className="font-bold text-navy">نتيجة الاستيراد — {file}</h3>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4"><Kpi label="أُضيفت" value={done.inserted} tone="forest" /><Kpi label="حُدّثت" value={done.updated} /><Kpi label="تُخطّيت" value={done.skipped} tone="muted" /><Kpi label="فشلت" value={done.failed} tone={done.failed ? "danger" : "muted"} /></div>
          {!!done.errors.length && <ul className="max-h-60 overflow-auto text-sm text-danger">{done.errors.map((e) => <li key={e.row}>الصف {e.row}: {e.error}</li>)}</ul>}
          <button className="btn-ghost btn-sm" onClick={reset}>استيراد ملف آخر</button>
        </div>
      )}
    </div>
  );
}
