"use client";
/**
 * "Needs action now": every alert has one owner and a deadline. The owner marks it done or snoozes it with a reason;
 * a manager can hand it to someone else. Alerts nobody touches by the deadline are escalated (server side).
 */
import { useState } from "react";
import Link from "next/link";
import { sb } from "@/lib/supabase";
import { useAuth } from "@/lib/auth";
import { useLoad, useOps } from "@/lib/ops/data";
import { todayRiyadh } from "@/lib/ops/labels";
import { Field, Modal, useToast } from "@/components/ui";

export interface AlertV { key?: string; title: string; detail: string; href: string; level: "red" | "amber" }
interface Row { key: string; dir_code: string; unit_code: string | null; title: string; detail: string | null; href: string | null; level: "red" | "amber"; owner_id: string | null;
  status: "open" | "done" | "snoozed" | "resolved"; due_at: string | null; snooze_until: string | null; note: string | null; escalated_at: string | null }

const addDays = (d: string, n: number) => { const x = new Date(d + "T00:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

function due(at: string | null) {
  if (!at) return null;
  const h = Math.round((new Date(at).getTime() - Date.now()) / 3600_000);
  if (h < 0) return <span className="font-bold text-danger">متأخر {-h < 48 ? `${-h} ساعة` : `${Math.round(-h / 24)} يوم`}</span>;
  return <span className={h < 6 ? "font-bold text-warn" : ""}>متبقٍ {h < 48 ? `${h} ساعة` : `${Math.round(h / 24)} يوم`}</span>;
}

/**
 * dir: the alerts of one directorate (merged with the live list `live` when given).
 * mine: only those I own.
 */
export function AlertList({ live, dir, mine, title = "يحتاج تدخل الآن", empty = "لا شيء يحتاج تدخلًا الآن" }: { live?: AlertV[]; dir?: string; mine?: boolean; title?: string; empty?: string }) {
  const me = useAuth().profile?.id ?? "";
  const rows = useLoad<Row[]>(() => {
    let q = sb().from("ops_alerts").select("*").in("status", ["open", "snoozed", "done"]).gte("last_seen", new Date(Date.now() - 30 * 86400_000).toISOString());
    if (dir) q = q.eq("dir_code", dir);
    if (mine) q = q.eq("owner_id", me).eq("status", "open");
    return q.order("due_at").limit(200);
  }, [dir, mine, me]);
  const [act, setAct] = useState<Row | null>(null);
  const [all, setAll] = useState(false);
  const byKey = new Map((rows.data ?? []).map((r) => [r.key, r]));
  // live alerts not synced yet still show (without an owner) until the next 10-minute cycle
  const items: (Row & { live?: boolean })[] = live
    ? live.map((a) => byKey.get(a.key ?? "") ?? ({ key: a.key ?? a.title, dir_code: dir ?? "", unit_code: null, title: a.title, detail: a.detail, href: a.href, level: a.level, owner_id: null, status: "open", due_at: null, snooze_until: null, note: null, escalated_at: null, live: true }))
    : rows.data ?? [];
  const open = items.filter((r) => r.status === "open").sort((a, b) => (a.level === b.level ? (a.due_at ?? "z").localeCompare(b.due_at ?? "z") : a.level === "red" ? -1 : 1));
  if (!open.length) return <div className="card p-3 text-sm text-forest">✓ {empty}</div>;
  const shown = all ? open : open.slice(0, 3);
  return (
    <section className="card p-0" data-tour="alerts">
      <h2 className="flex items-center gap-2 px-4 pt-3 text-sm font-bold text-navy">{title}
        <span className="rounded-full bg-danger/10 px-2 text-xs tabular-nums text-danger">{open.length}</span></h2>
      <ul className="divide-y divide-sand">
        {shown.map((a) => (
          <li key={a.key} className="flex items-center gap-3 px-4 py-2.5">
            <span className={`h-2 w-2 shrink-0 rounded-full ${a.level === "red" ? "bg-danger" : "bg-warn"}`} />
            <div className="min-w-0 flex-1">
              <Link href={a.href ?? "#"} className="block truncate text-sm font-semibold hover:underline">{a.title}</Link>
              {(a.due_at || a.escalated_at) && <span className="text-[11px] text-muted">{due(a.due_at)}{a.escalated_at ? <span className="ms-2 font-bold text-danger">صُعّد</span> : null}</span>}
            </div>
            {!a.live && <button className="btn-ghost btn-sm h-8 shrink-0 px-3 text-xs" onClick={() => setAct(a)}>إجراء</button>}
          </li>
        ))}
      </ul>
      {open.length > 3 && <button className="w-full border-t border-sand py-2 text-xs font-semibold text-navy" onClick={() => setAll(!all)}>{all ? "عرض أقل" : `عرض الكل (${open.length})`}</button>}
      {act && <ActModal row={act} onClose={() => setAct(null)} onDone={() => { setAct(null); void rows.reload(); }} />}
    </section>
  );
}

function ActModal({ row, onClose, onDone }: { row: Row; onClose: () => void; onDone: () => void }) {
  const ops = useOps();
  const me = useAuth().profile?.id ?? "";
  const canAssign = ops.can("reports.view") || ops.can("settings.manage");
  const [kind, setKind] = useState<"done" | "snooze" | "assign">("done");
  const toast = useToast();
  const today = todayRiyadh();
  const [note, setNote] = useState("");
  const [until, setUntil] = useState(addDays(today, 2));
  const [owner, setOwner] = useState("");
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    const { error } = await sb().rpc("act_on_alert", { p_key: row.key, p_action: kind, p_note: note || null, p_until: kind === "snooze" ? until : null, p_owner: kind === "assign" ? owner || null : null });
    setBusy(false);
    if (error) return toast(error.message, "err");
    toast(kind === "done" ? "تم ✓" : kind === "snooze" ? "أُجّل ✓" : "أُسند ✓"); onDone();
  };
  return (
    <Modal open title={row.title} onClose={onClose}
      footer={<><button className="btn-primary flex-1" disabled={busy || (kind === "snooze" && note.trim().length < 3) || (kind === "assign" && !owner)} onClick={save}>حفظ</button><button className="btn-ghost" onClick={onClose}>إلغاء</button></>}>
      <div className="space-y-3">
        {row.detail && <p className="text-sm text-muted">{row.detail}</p>}
        <p className="text-xs text-muted">المسؤول: {row.owner_id ? (row.owner_id === me ? "أنت" : ops.person(row.owner_id)) : "لم يُعيّن بعد"}</p>
        <div className="grid grid-cols-3 gap-2">
          {([["done", "تم"], ["snooze", "تأجيل"], ...(canAssign ? [["assign", "إسناد"]] : [])] as [typeof kind, string][]).map(([k, l]) => (
            <button key={k} className={`rounded-xl border p-2 text-sm font-semibold ${kind === k ? "border-navy bg-navy text-white" : "border-sand"}`} onClick={() => setKind(k)}>{l}</button>
          ))}
        </div>
        {kind === "assign" ? (
          <Field label="المسؤول">
            <select className="input" value={owner} onChange={(e) => setOwner(e.target.value)}>
              <option value="">اختر موظفًا</option>
              {ops.people.filter((p) => p.active).map((p) => <option key={p.id} value={p.id}>{p.full_name}{p.department_id ? ` — ${ops.dept(p.department_id)}` : ""}</option>)}
            </select>
          </Field>
        ) : (
          <>
            {kind === "snooze" && <Field label="حتى تاريخ (حتى 14 يومًا)"><input type="date" className="input" min={addDays(today, 1)} max={addDays(today, 14)} value={until} onChange={(e) => setUntil(e.target.value)} /></Field>}
            <Field label={kind === "snooze" ? "سبب التأجيل (مطلوب)" : "ما الذي تم؟ (اختياري)"}><textarea className="input min-h-20" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
            {kind === "done" && <p className="text-xs text-muted">إذا بقي السبب قائمًا يبقى التنبيه منجزًا. وإذا زال ثم عاد، يُفتح من جديد.</p>}
          </>
        )}
      </div>
    </Modal>
  );
}
