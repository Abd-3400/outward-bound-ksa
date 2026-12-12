"use client";
import { useState } from "react";
import Link from "next/link";
import { AlertTriangle, Plus } from "lucide-react";
import { sb } from "@/lib/supabase";
import { useLoad, useOps } from "@/lib/ops/data";
import { useAuth } from "@/lib/auth";
import type { OpsCourse } from "@/lib/ops/types";
import { ALLOC_STATUS, ASSET_STATUS, CONDITION } from "@/lib/ops/labels";
import { Field, Modal, useToast } from "@/components/ui";
import { Spinner } from "@/components/brand";
import { Confirm, Empty, Pill, fmtDT } from "../ui";
import type { Tone } from "@/lib/ops/labels";

type A = {
  id: string; course_id: string; asset_id: string | null; inventory_item_id: string | null; kind: "asset" | "item"; code: string; name: string;
  quantity_required: number; quantity_issued: number; quantity_returned: number; quantity_lost: number; quantity_damaged: number;
  condition_before: string | null; condition_after: string | null; status: string; issue_date: string | null; return_date: string | null;
  issued_by: string | null; returned_by: string | null; notes: string | null; total_stock: number | null; available_qty: number | null; conflicts: number;
};
type Asset = { id: string; asset_code: string; asset_name: string; status: string; condition: string };
type Item = { id: string; item_code: string; name_ar: string; total_stock: number; unit: string };
const M = (m: Record<string, { label: string; tone: Tone }>) => m;
const COND_OPTS = ["new", "good", "fair", "poor", "damaged"];

export function Equipment({ course }: { course: OpsCourse }) {
  const ops = useOps();
  const toast = useToast();
  const { profile } = useAuth();
  const canManage = ops.can("assets.manage") || ops.can("logistics.manage") || profile?.role === "warehouse" || profile?.role === "admin";
  const list = useLoad<A[]>(() => sb().from("course_allocations_v").select("*").eq("course_id", course.id).order("kind").order("name"), [course.id]);
  const legacy = useLoad<{ id: string; status: string } | null>(() => sb().from("equipment_orders").select("id,status").eq("course_id", course.id).maybeSingle(), [course.id]);
  const [add, setAdd] = useState(false);
  const [ret, setRet] = useState<A | null>(null);

  const update = async (id: string, v: Record<string, unknown>) => {
    const { data, error } = await sb().from("course_equipment_allocations").update(v).eq("id", id).select("id");
    if (error) return toast(error.message, "err");
    if (!data?.length) return toast("ليست لديك صلاحية على هذا التوزيع", "err");
    toast("تم ✓"); void list.reload();
  };
  if (!list.data) return <Spinner />;
  const rows = list.data;
  const out = rows.filter((r) => r.status === "issued").length;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-bold text-navy">توزيع المعدات</h3>
        <span className="text-xs text-muted">{rows.filter((r) => r.status === "planned").length} مخطط · {out} مصروف · {rows.filter((r) => r.status === "returned").length} مُرجَع</span>
        {canManage && <button className="btn-primary btn-sm ms-auto" onClick={() => setAdd(true)}><Plus className="h-4 w-4" /> إضافة معدّة</button>}
      </div>
      {legacy.data && <div className="card p-3 text-sm">لهذا الكورس طلب عهدة ميداني (صرف واستلام بتوقيع) في تطبيق الميدان — الحالة: <b>{({ issued: "مصروف", received: "مستلم", returned: "مُرجَع", verified: "مُطابَق" } as Record<string, string>)[legacy.data.status]}</b> · <Link className="text-navy underline" href={`/order?course=${course.id}`}>فتح الطلب</Link></div>}
      {!rows.length ? <Empty title="لا توجد معدات مخصصة لهذا الكورس" hint="خصّص أصولًا (برقم تسلسلي) أو أصنافًا من المخزون، ثم سجّل الصرف والإرجاع." /> : (
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-sand-light/60 text-xs text-muted"><tr><th className="p-2 text-start">المعدّة</th><th className="p-2 text-start">المطلوب</th><th className="p-2 text-start">المصروف</th><th className="p-2 text-start">الإرجاع</th><th className="p-2 text-start">الحالة الفنية</th><th className="p-2 text-start">الحالة</th><th /></tr></thead>
            <tbody className="divide-y divide-sand">
              {rows.map((r) => (
                <tr key={r.id} className="align-top">
                  <td className="p-2"><div className="font-semibold">{r.name}</div><div className="text-xs text-muted">{r.code} · {r.kind === "asset" ? "أصل" : "صنف مخزون"}</div>
                    {r.conflicts > 0 && <div className="flex items-center gap-1 text-xs text-danger"><AlertTriangle className="h-3 w-3" /> محجوز لكورس متداخل</div>}
                    {r.kind === "item" && r.status === "planned" && r.available_qty != null && r.available_qty < r.quantity_required && <div className="flex items-center gap-1 text-xs text-danger"><AlertTriangle className="h-3 w-3" /> المتاح {r.available_qty} فقط</div>}
                  </td>
                  <td className="p-2">{r.quantity_required}{r.kind === "item" && r.available_qty != null ? <div className="text-[11px] text-muted">متاح {r.available_qty}</div> : null}</td>
                  <td className="p-2">{r.quantity_issued || "—"}{r.issue_date && <div className="text-[11px] text-muted">{fmtDT(r.issue_date)} · {ops.person(r.issued_by)}</div>}</td>
                  <td className="p-2">{r.status === "returned" ? <>{r.quantity_returned} سليم{r.quantity_damaged ? ` · ${r.quantity_damaged} تالف` : ""}{r.quantity_lost ? ` · ${r.quantity_lost} مفقود` : ""}<div className="text-[11px] text-muted">{fmtDT(r.return_date)} · {ops.person(r.returned_by)}</div></> : "—"}</td>
                  <td className="p-2 text-xs">{r.condition_before ? <>قبل: <Pill map={M(CONDITION)} value={r.condition_before} /></> : null}{r.condition_after ? <div>بعد: <Pill map={M(CONDITION)} value={r.condition_after} /></div> : null}</td>
                  <td className="p-2"><Pill map={M(ALLOC_STATUS)} value={r.status} /></td>
                  <td className="whitespace-nowrap p-2 text-end">
                    {canManage && r.status === "planned" && <Confirm label="صرف" message={`صرف ${r.quantity_required} × ${r.name} للكورس؟`} onConfirm={() => update(r.id, { status: "issued", condition_before: r.condition_before ?? "good" })} className="btn-primary btn-sm" />}
                    {canManage && r.status === "issued" && <button className="btn-primary btn-sm" onClick={() => setRet(r)}>تسجيل الإرجاع</button>}
                    {canManage && ["planned", "issued"].includes(r.status) && <Confirm label="إلغاء" message="إلغاء هذا التوزيع؟" onConfirm={() => update(r.id, { status: "cancelled" })} />}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {add && <AddAllocation course={course} onClose={() => setAdd(false)} onDone={() => { setAdd(false); void list.reload(); }} />}
      {ret && <ReturnModal a={ret} onClose={() => setRet(null)} onSave={async (v) => { await update(ret.id, v); setRet(null); }} />}
    </div>
  );
}

function AddAllocation({ course, onClose, onDone }: { course: OpsCourse; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const [kind, setKind] = useState<"asset" | "item">("item");
  const [id, setId] = useState("");
  const [qty, setQty] = useState(1);
  const [busy, setBusy] = useState(false);
  const assets = useLoad<Asset[]>(() => sb().from("assets").select("id,asset_code,asset_name,status,condition").is("deleted_at", null).in("status", ["available", "allocated"]).order("asset_code"), []);
  const items = useLoad<Item[]>(() => sb().from("items").select("id,item_code,name_ar,total_stock,unit").eq("active", true).order("name_ar"), []);
  const save = async () => {
    if (!id) return toast("اختر المعدّة", "warn");
    setBusy(true);
    const v: Record<string, unknown> = kind === "asset" ? { course_id: course.id, asset_id: id } : { course_id: course.id, inventory_item_id: id, quantity_required: Math.max(1, qty) };
    const { error } = await sb().from("course_equipment_allocations").insert(v);
    setBusy(false);
    if (error) return toast(error.message.includes("alloc_") ? "هذه المعدّة مضافة للكورس مسبقًا" : error.message, "err");
    toast("أضيفت ✓"); onDone();
  };
  return (
    <Modal open onClose={onClose} title="إضافة معدّة للكورس" footer={<><button className="btn-primary flex-1" disabled={busy} onClick={save}>إضافة</button><button className="btn-ghost" onClick={onClose}>إلغاء</button></>}>
      <div className="grid gap-3">
        <div className="flex gap-2">{(["item", "asset"] as const).map((k) => <button key={k} className={`flex-1 rounded-xl border-2 p-2 text-sm font-semibold ${kind === k ? "border-navy bg-navy/5 text-navy" : "border-sand"}`} onClick={() => { setKind(k); setId(""); }}>{k === "item" ? "صنف من المخزون (كمية)" : "أصل برقم تسلسلي"}</button>)}</div>
        {kind === "asset" ? (
          <Field label="الأصل"><select className="input" value={id} onChange={(e) => setId(e.target.value)}><option value="">—</option>{(assets.data ?? []).map((a) => <option key={a.id} value={a.id}>{a.asset_code} · {a.asset_name}{a.status !== "available" ? ` (${ASSET_STATUS[a.status]?.label})` : ""}</option>)}</select></Field>
        ) : (
          <>
            <Field label="الصنف"><select className="input" value={id} onChange={(e) => setId(e.target.value)}><option value="">—</option>{(items.data ?? []).map((a) => <option key={a.id} value={a.id}>{a.item_code} · {a.name_ar} (المخزون {a.total_stock} {a.unit})</option>)}</select></Field>
            <Field label="الكمية المطلوبة"><input type="number" min={1} className="input" value={qty} onChange={(e) => setQty(Number(e.target.value))} /></Field>
          </>
        )}
        <p className="text-xs text-muted">يمنع النظام حجز الأصل نفسه لكورسين متداخلين، ويمنع صرف كمية تتجاوز المخزون المتاح في نفس الفترة.</p>
      </div>
    </Modal>
  );
}

function ReturnModal({ a, onClose, onSave }: { a: A; onClose: () => void; onSave: (v: Record<string, unknown>) => Promise<void> }) {
  const toast = useToast();
  const [v, setV] = useState({ returned: a.quantity_issued, damaged: 0, lost: 0, cond: "good", notes: "" });
  const sum = v.returned + v.damaged + v.lost;
  const save = () => {
    if (sum !== a.quantity_issued) return toast(`المجموع يجب أن يساوي المصروف (${a.quantity_issued})`, "warn");
    if ((v.damaged || v.lost || ["poor", "damaged"].includes(v.cond)) && !v.notes.trim()) return toast("اكتب ملاحظة عن التلف أو الفقد", "warn");
    return onSave({ status: "returned", quantity_returned: v.returned, quantity_damaged: v.damaged, quantity_lost: v.lost, condition_after: v.cond, notes: v.notes || a.notes });
  };
  const n = (k: "returned" | "damaged" | "lost", label: string) => <Field label={label}><input type="number" min={0} max={a.quantity_issued} className="input" value={v[k]} onChange={(e) => setV({ ...v, [k]: Math.max(0, Number(e.target.value)) })} /></Field>;
  return (
    <Modal open onClose={onClose} title={`إرجاع: ${a.name}`} footer={<><button className="btn-primary flex-1" onClick={save}>تسجيل الإرجاع</button><button className="btn-ghost" onClick={onClose}>إلغاء</button></>}>
      <div className="grid gap-3">
        <p className="text-sm">المصروف: <b>{a.quantity_issued}</b></p>
        <div className="grid grid-cols-3 gap-2">{n("returned", "سليم")}{n("damaged", "تالف")}{n("lost", "مفقود")}</div>
        <Field label="الحالة الفنية عند الإرجاع"><select className="input" value={v.cond} onChange={(e) => setV({ ...v, cond: e.target.value })}>{COND_OPTS.map((c) => <option key={c} value={c}>{CONDITION[c].label}</option>)}</select></Field>
        <Field label="ملاحظات"><textarea className="input" value={v.notes} onChange={(e) => setV({ ...v, notes: e.target.value })} /></Field>
        <p className={`text-xs ${sum === a.quantity_issued ? "text-forest" : "text-danger"}`}>المجموع {sum} من {a.quantity_issued}. المفقود يُخصم من المخزون، والأصل التالف يحوَّل للصيانة تلقائيًا.</p>
      </div>
    </Modal>
  );
}
