"use client";
/**
 * "Needs action now": every alert has one owner and a deadline. The owner marks it done or snoozes it with a reason;
 * a manager can hand it to someone else. Alerts nobody touches by the deadline are escalated (server side).
 */
import { useState } from "react";
import Link from "next/link";
import { AlertTriangle, CheckCircle2, Clock, UserRound } from "lucide-react";
import { sb } from "@/lib/supabase";
import { useAuth } from "@/lib/auth";
import { useLoad, useOps } from "@/lib/ops/data";
import { todayRiyadh } from "@/lib/ops/labels";
import { Field, Modal, useToast } from "@/components/ui";
import { fmtD } from "./ui";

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
  const ops = useOps();
  const me = useAuth().profile?.id ?? "";
  const rows = useLoad<Row[]>(() => {
    let q = sb().from("ops_alerts").select("*").in("status", ["open", "snoozed", "done"]).gte("last_seen", new Date(Date.now() - 30 * 86400_000).toISOString());
    if (dir) q = q.eq("dir_code", dir);
    if (mine) q = q.eq("owner_id", me).eq("status", "open");
    return q.order("due_at").limit(200);
  }, [dir, mine, me]);
  const [act, setAct] = useState<{ row: Row; kind: "done" | "snooze" | "assign" } | null>(null);
  const [showClosed, setShowClosed] = useState(false);
  const byKey = new Map((rows.data ?? []).map((r) => [r.key, r]));
  // live alerts not synced yet still show (without an owner) until the next 10-minute cycle
  const items: (Row & { live?: boolean })[] = live
    ? live.map((a) => byKey.get(a.key ?? "") ?? ({ key: a.key ?? a.title, dir_code: dir ?? "", unit_code: null, title: a.title, detail: a.detail, href: a.href, level: a.level, owner_id: null, status: "open", due_at: null, snooze_until: null, note: null, escalated_at: null, live: true }))
    : rows.data ?? [];
  const open = items.filter((r) => r.status === "open").sort((a, b) => (a.level === b.level ? (a.due_at ?? "z").localeCompare(b.due_at ?? "z") : a.level === "red" ? -1 : 1));
  const closed = items.filter((r) => r.status !== "open");
  if (!open.length && !closed.length) return <div className="card flex items-center gap-2 border border-forest/30 p-3 text-sm text-forest"><CheckCircle2 className="h-5 w-5" /> {empty}</div>;
  return (
    <section className="card p-0" data-tour="alerts">
      <h2 className="flex items-center gap-2 border-b border-sand px-4 py-2.5 text-sm font-bold text-danger"><AlertTriangle className="h-4 w-4" /> {title}
        <span className="rounded-full bg-danger/10 px-2 text-xs tabular-nums">{open.length}</span>
        {closed.length > 0 && <button className="ms-auto text-xs font-semibold text-muted underline" onClick={() => setShowClosed(!showClosed)}>{showClosed ? "إخفاء" : "عرض"} المؤجلة والمنجزة ({closed.length})</button>}</h2>
      {!open.length && <p className="px-4 py-3 text-sm text-forest">{empty}</p>}
      <ul className="max-h-[26rem] divide-y divide-sand overflow-y-auto">
        {[...open, ...(showClosed ? closed : [])].map((a) => (
          <li key={a.key} className={`flex items-start gap-2 px-4 py-2.5 ${a.status !== "open" ? "opacity-60" : ""}`}>
            <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${a.level === "red" ? "bg-danger" : "bg-warn"}`} />
            <div className="min-w-0 flex-1">
              <Link href={a.href ?? "#"} className="block text-sm font-semibold hover:underline">{a.title}</Link>
              {a.detail && <span className="block text-xs text-muted">{a.detail}</span>}
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted">
                <span className="inline-flex items-center gap-1"><UserRound className="h-3 w-3" />{a.owner_id ? (a.owner_id === me ? "أنت" : ops.person(a.owner_id)) : a.live ? "يُسند خلال دقائق" : "بدون مسؤول — عيّن رئيس القسم"}</span>
                {a.status === "open" && a.due_at && <span className="inline-flex items-center gap-1"><Clock className="h-3 w-3" />{due(a.due_at)}</span>}
                {a.escalated_at && a.status === "open" && <span className="rounded-full bg-danger/10 px-1.5 font-bold text-danger">صُعّد للمدير</span>}
                {a.status === "snoozed" && <span>مؤجل حتى {fmtD(a.snooze_until?.slice(0, 10))}: {a.note}</span>}
                {a.status === "done" && <span className="text-forest">تم{a.note ? `: ${a.note}` : ""}</span>}
              </div>
            </div>
            {a.status === "open" && !a.live && (
              <div className="flex shrink-0 flex-wrap justify-end gap-1">
                <button className="btn-ghost btn-sm h-7 px-2 text-xs" onClick={() => setAct({ row: a, kind: "done" })}>تم</button>
                <button className="btn-ghost btn-sm h-7 px-2 text-xs" onClick={() => setAct({ row: a, kind: "snooze" })}>تأجيل</button>
                {ops.can("reports.view") || ops.can("settings.manage") ? <button className="btn-ghost btn-sm h-7 px-2 text-xs" onClick={() => setAct({ row: a, kind: "assign" })}>إسناد</button> : null}
              </div>
            )}
          </li>
        ))}
      </ul>
      {act && <ActModal row={act.row} kind={act.kind} onClose={() => setAct(null)} onDone={() => { setAct(null); void rows.reload(); }} />}
    </section>
  );
}

function ActModal({ row, kind, onClose, onDone }: { row: Row; kind: "done" | "snooze" | "assign"; onClose: () => void; onDone: () => void }) {
  const ops = useOps();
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
  const titles = { done: "تم التعامل مع التنبيه", snooze: "تأجيل التنبيه", assign: "إسناد التنبيه" };
  return (
    <Modal open title={titles[kind]} onClose={onClose}
      footer={<><button className="btn-primary flex-1" disabled={busy || (kind === "snooze" && note.trim().length < 3) || (kind === "assign" && !owner)} onClick={save}>حفظ</button><button className="btn-ghost" onClick={onClose}>إلغاء</button></>}>
      <div className="space-y-3">
        <p className="text-sm font-semibold">{row.title}</p>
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
