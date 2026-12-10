"use client";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Camera, Check, PackageCheck, Send, Undo2, ClipboardCheck, History } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { useCached, useQueryParam } from "@/lib/hooks";
import { sb } from "@/lib/supabase";
import { photoUrl, write, writeAll, type NewOp } from "@/lib/offline";
import type { Course, EquipmentOrder, Item, ItemCategory, OrderLine, Participant, Profile } from "@/lib/types";
import { CATEGORY_LABELS, STATUS_LABELS, STATUS_STEPS } from "@/lib/constants";
import { defaultQty } from "@/lib/quantities";
import { fmtDate } from "@/lib/format";
import { Badge, PageHeader, SignaturePad, Stepper, savedMsg, useToast } from "@/components/ui";
import { EmptyState, Spinner } from "@/components/brand";

const CATS: ItemCategory[] = ["individual", "group", "consumable"];

export default function OrderPage() {
  const id = useQueryParam("id");
  const courseParam = useQueryParam("course");
  if (id) return <ExistingOrder id={id} />;
  if (courseParam) return <NewOrder courseId={courseParam} />;
  return null;
}

// ======================================================================= ISSUE (صرف)
function NewOrder({ courseId }: { courseId: string }) {
  const { profile } = useAuth();
  const toast = useToast();
  const router = useRouter();
  const course = useCached<Course>("course:" + courseId, () => sb().from("courses").select("*").eq("id", courseId).single());
  const parts = useCached<Participant[]>("parts:" + courseId, () => sb().from("participants").select("*").eq("course_id", courseId));
  const items = useCached<Item[]>("stock", () => sb().from("stock_overview").select("*").eq("active", true).order("sort_order"));
  const existing = useCached<EquipmentOrder[]>("order-of:" + courseId, () => sb().from("equipment_orders").select("*").eq("course_id", courseId));
  const [qty, setQty] = useState<Record<string, number>>({});
  const [sig, setSig] = useState<string | null>(null);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!course.data || !parts.data || !items.data) return;
    const n = parts.data.length;
    const t = course.data.teams_count;
    setQty(Object.fromEntries(items.data.map((i) => [i.id, defaultQty(i, n, t)])));
  }, [course.data, parts.data, items.data]);

  const existingId = existing.data?.[0]?.id;
  useEffect(() => {
    if (existingId) router.replace(`/order?id=${existingId}`);
  }, [existingId, router]);

  if (existingId) return <Spinner />;
  if (!course.data || !items.data || !parts.data) return <Spinner />;
  if (profile && !["admin", "warehouse"].includes(profile.role)) return <EmptyState title="الصرف من صلاحية مسؤول المستودع" />;

  const issue = async () => {
    if (!sig) return toast("يرجى التوقيع قبل الإرسال", "warn");
    setBusy(true);
    const orderId = crypto.randomUUID();
    const lines = items.data!.filter((i) => (qty[i.id] ?? 0) > 0).map((i) => ({ id: crypto.randomUUID(), order_id: orderId, item_id: i.id, qty_issued: qty[i.id] }));
    try {
      const res = await writeAll([
        { kind: "insert", table: "equipment_orders", values: { id: orderId, course_id: courseId, status: "issued", issued_by: profile!.id, issued_at: new Date().toISOString(), issue_signature: sig, notes: notes || null } },
        { kind: "insert", table: "order_lines", values: lines },
      ]);
      toast(savedMsg(res, "تم صرف المعدات وإرسالها للمدرب"));
      router.replace(`/order?id=${orderId}`);
    } catch (e) {
      toast((e as Error).message, "err");
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4 pb-8">
      <PageHeader title="صرف المعدات" subtitle={`${course.data.name} · ${parts.data.length} مشارك · ${course.data.teams_count} فرق`} back="/orders" />
      <p className="rounded-2xl bg-navy/5 p-3 text-sm text-navy">الكميات محسوبة تلقائيًا من القواعد. عدّل ما تحتاجه ثم وقّع وأرسل.</p>
      {CATS.map((cat) => (
        <div key={cat} className="card p-4">
          <h2 className="mb-3 font-bold text-navy">معدات {CATEGORY_LABELS[cat]}</h2>
          <div className="divide-y divide-sand">
            {items.data!.filter((i) => i.category === cat).map((i) => {
              const avail = i.total_stock - (i.category === "consumable" ? 0 : i.out_qty ?? 0);
              const over = (qty[i.id] ?? 0) > avail;
              return (
                <div key={i.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <div className="font-semibold">{i.name_ar}</div>
                    <div className={`text-xs ${over ? "font-bold text-danger" : "text-muted"}`}>متاح {avail}{over ? " — الكمية أكبر من المتاح" : ""}</div>
                  </div>
                  <Stepper value={qty[i.id] ?? 0} onChange={(v) => setQty((q) => ({ ...q, [i.id]: v }))} />
                </div>
              );
            })}
          </div>
        </div>
      ))}
      <div className="card space-y-4 p-4">
        <textarea className="input" placeholder="ملاحظات للمدرب (اختياري)" value={notes} onChange={(e) => setNotes(e.target.value)} />
        <SignaturePad label="توقيع مسؤول المستودع" onChange={setSig} />
        <button className="btn-accent w-full" onClick={issue} disabled={busy}><Send className="h-5 w-5" /> صرف وإرسال</button>
      </div>
    </div>
  );
}

// ======================================================================= EXISTING ORDER
type LineState = OrderLine & { item: Item };

function ExistingOrder({ id }: { id: string }) {
  const { profile } = useAuth();
  const toast = useToast();
  const order = useCached<EquipmentOrder[]>("order:" + id, () => sb().from("equipment_orders").select("*").eq("id", id), { table: "equipment_orders", pk: ["id"], filter: (r) => r.id === id });
  const lines = useCached<OrderLine[]>("lines:" + id, () => sb().from("order_lines").select("*").eq("order_id", id), { table: "order_lines", pk: ["id"], filter: (r) => r.order_id === id });
  const items = useCached<Item[]>("items", () => sb().from("items").select("*").order("sort_order"));
  const o = order.data?.[0];
  const course = useCached<Course>(o ? "course:" + o.course_id : null, () => sb().from("courses").select("*").eq("id", o!.course_id).single());
  const people = useCached<Profile[]>("profiles", () => sb().from("profiles").select("*"));
  const [edit, setEdit] = useState<Record<string, Partial<OrderLine>>>({});
  const [previews, setPreviews] = useState<Record<string, string>>({});
  const [sig, setSig] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const rows: LineState[] = useMemo(() => {
    const im = new Map((items.data ?? []).map((i) => [i.id, i]));
    return (lines.data ?? [])
      .filter((l) => im.has(l.item_id))
      .map((l) => ({ ...l, ...edit[l.id], item: im.get(l.item_id)! }))
      .sort((a, b) => CATS.indexOf(a.item.category) - CATS.indexOf(b.item.category) || a.item.sort_order - b.item.sort_order);
  }, [lines.data, items.data, edit]);

  if (order.error) return <EmptyState title="تعذّر فتح الطلب" hint={order.error} />;
  if (!o || !lines.data || !items.data) return <Spinner />;
  const c = course.data;
  const role = profile?.role;
  const isWh = role === "admin" || role === "warehouse";
  const isTrainer = role === "admin" || (!!c && c.trainer_id === profile?.id);
  const pname = (uid: string | null) => people.data?.find((p) => p.id === uid)?.full_name ?? "—";
  const set = (lid: string, patch: Partial<OrderLine>) => setEdit((e) => ({ ...e, [lid]: { ...e[lid], ...patch } }));

  const mode: "receive" | "return" | "verify" | "view" =
    o.status === "issued" && isTrainer ? "receive" : o.status === "received" && isTrainer ? "return" : o.status === "returned" && isWh ? "verify" : "view";

  // ------------------------------------------------ helpers per stage
  const received = (l: LineState) => l.qty_received ?? l.qty_issued;
  const returned = (l: LineState) => l.qty_returned ?? received(l);
  const shortage = (l: LineState) => Math.max(0, received(l) - returned(l));
  const returnInvalid = rows.filter((l) => l.item.category !== "consumable" && shortage(l) > 0 && (l.qty_lost ?? 0) + (l.qty_damaged ?? 0) !== shortage(l));

  async function onPhoto(l: LineState, file: File) {
    const blob = await compress(file);
    const path = `orders/${o!.id}/${l.id}-${Date.now()}.jpg`;
    setPreviews((p) => ({ ...p, [l.id]: URL.createObjectURL(blob) }));
    try {
      await write({ kind: "upload", bucket: "equipment-photos", path, blob, contentType: "image/jpeg" });
      set(l.id, { photo_url: photoUrl(path) });
    } catch (e) {
      toast((e as Error).message, "err");
    }
  }

  async function submit() {
    if (mode === "view") return;
    if (mode !== "verify" && !sig) return toast("يرجى التوقيع أولًا", "warn");
    if (mode === "return" && returnInvalid.length) return toast("حدّد لكل نقص: مفقود أو تالف", "warn");
    if (mode === "receive" && rows.some((l) => received(l) !== l.qty_issued && !l.receive_note?.trim())) return toast("اكتب سبب الفرق لكل صنف مختلف", "warn");
    setBusy(true);
    const now = new Date().toISOString();
    const ops: NewOp[] = [];
    for (const l of rows) {
      if (mode === "receive") ops.push({ kind: "update", table: "order_lines", match: { id: l.id }, values: { qty_received: received(l), receive_note: l.receive_note ?? null } });
      if (mode === "return") {
        const isCons = l.item.category === "consumable";
        ops.push({ kind: "update", table: "order_lines", match: { id: l.id }, values: {
          qty_returned: isCons ? 0 : returned(l), qty_lost: isCons ? 0 : l.qty_lost ?? 0, qty_damaged: isCons ? 0 : l.qty_damaged ?? 0,
          return_note: l.return_note ?? null, photo_url: l.photo_url ?? null,
        } });
      }
      if (mode === "verify") {
        const v = l.qty_verified ?? l.qty_returned ?? 0;
        ops.push({ kind: "update", table: "order_lines", match: { id: l.id }, values: { qty_verified: v, verify_note: l.verify_note ?? null, qty_lost: l.qty_lost ?? 0, qty_damaged: l.qty_damaged ?? 0 } });
      }
    }
    const patch =
      mode === "receive" ? { status: "received", received_by: profile!.id, received_at: now, receive_signature: sig }
      : mode === "return" ? { status: "returned", returned_by: profile!.id, returned_at: now, return_signature: sig }
      : { status: "verified", verified_by: profile!.id, verified_at: now };
    ops.push({ kind: "update", table: "equipment_orders", match: { id: o!.id }, values: patch });
    try {
      const res = await writeAll(ops);
      toast(savedMsg(res, mode === "receive" ? "تم تأكيد الاستلام" : mode === "return" ? "تم تسجيل الإرجاع" : "تمت المطابقة وإغلاق الطلب"));
      setEdit({});
      setSig(null);
      await Promise.all([order.reload(), lines.reload()]);
    } catch (e) {
      toast((e as Error).message, "err");
    } finally {
      setBusy(false);
    }
  }

  const stepIdx = STATUS_STEPS.indexOf(o.status);

  return (
    <div className="space-y-4 pb-8">
      <PageHeader title="طلب المعدات" subtitle={c?.name} back="/orders" />

      {/* Status stepper */}
      <div className="card p-4">
        <div className="flex items-center justify-between">
          {STATUS_STEPS.map((s, i) => (
            <div key={s} className="flex flex-1 flex-col items-center gap-1">
              <div className={`grid h-9 w-9 place-items-center rounded-full text-sm font-bold ${i <= stepIdx ? "bg-forest text-white" : "bg-sand text-ink/50"}`}>
                {i <= stepIdx ? <Check className="h-5 w-5" /> : i + 1}
              </div>
              <span className={`text-xs font-semibold ${i <= stepIdx ? "text-forest" : "text-muted"}`}>{STATUS_LABELS[s]}</span>
            </div>
          ))}
        </div>
        <div className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-[11px] text-muted">
          <span>الصرف: {pname(o.issued_by)} · {fmtDate(o.issued_at, true)}</span>
          {o.received_at && <span>الاستلام: {pname(o.received_by)} · {fmtDate(o.received_at, true)}</span>}
          {o.returned_at && <span>الإرجاع: {pname(o.returned_by)} · {fmtDate(o.returned_at, true)}</span>}
          {o.verified_at && <span>المطابقة: {pname(o.verified_by)} · {fmtDate(o.verified_at, true)}</span>}
        </div>
        {o.notes && <p className="mt-3 rounded-xl bg-sand-light p-2 text-sm">📝 {o.notes}</p>}
      </div>

      {mode !== "view" && (
        <div className="rounded-2xl bg-desert/10 p-3 text-sm font-semibold text-desert">
          {mode === "receive" && "راجع الكميات: اضغط ✓ للمطابق، أو عدّل الكمية واكتب ملاحظة عند وجود فرق."}
          {mode === "return" && "أدخل الكميات المُرجعة. أي نقص يجب تصنيفه: مفقود أو تالف (يمكن إرفاق صورة)."}
          {mode === "verify" && "أعد العدّ وأكّد الكميات أو صحّحها، ثم أغلق الطلب."}
        </div>
      )}

      {CATS.map((cat) => {
        const list = rows.filter((l) => l.item.category === cat);
        if (!list.length) return null;
        return (
          <div key={cat} className="card p-4">
            <h2 className="mb-2 font-bold text-navy">{CATEGORY_LABELS[cat]}</h2>
            <div className="divide-y divide-sand">
              {list.map((l) => (
                <LineRow key={l.id} l={l} mode={mode} set={set} received={received(l)} returned={returned(l)} shortage={shortage(l)}
                  preview={previews[l.id]} onPhoto={(f) => onPhoto(l, f)} invalid={returnInvalid.some((x) => x.id === l.id)} />
              ))}
            </div>
          </div>
        );
      })}

      {mode !== "view" && (
        <div className="card space-y-4 p-4">
          {mode !== "verify" && <SignaturePad label={mode === "receive" ? "توقيع المدرب (استلام)" : "توقيع المدرب (إرجاع)"} onChange={setSig} />}
          <button className={mode === "verify" ? "btn-secondary w-full" : "btn-primary w-full"} onClick={submit} disabled={busy}>
            {mode === "receive" && <><PackageCheck className="h-5 w-5" /> تأكيد الاستلام</>}
            {mode === "return" && <><Undo2 className="h-5 w-5" /> تسجيل الإرجاع</>}
            {mode === "verify" && <><ClipboardCheck className="h-5 w-5" /> مطابقة وإغلاق الطلب</>}
          </button>
        </div>
      )}

      <Signatures o={o} />
      {isWh && <AuditTrail orderId={o.id} lineIds={(lines.data ?? []).map((l) => l.id)} people={people.data ?? []} />}
    </div>
  );
}

function LineRow({ l, mode, set, received, returned, shortage, preview, onPhoto, invalid }: {
  l: LineState; mode: string; set: (id: string, p: Partial<OrderLine>) => void; received: number; returned: number; shortage: number;
  preview?: string; onPhoto: (f: File) => void; invalid: boolean;
}) {
  const isCons = l.item.category === "consumable";
  return (
    <div className="py-3">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="font-semibold">{l.item.name_ar}</div>
          <div className="text-xs text-muted">
            صُرف {l.qty_issued}
            {l.qty_received != null && mode !== "receive" && <> · استُلم {l.qty_received}</>}
            {l.qty_returned != null && mode !== "return" && !isCons && <> · أُرجع {l.qty_returned}</>}
            {l.qty_verified != null && mode !== "verify" && !isCons && <> · طوبق {l.qty_verified}</>}
          </div>
        </div>
        {mode === "receive" && (
          <div className="flex items-center gap-2">
            <button onClick={() => set(l.id, { qty_received: l.qty_issued, receive_note: null })}
              className={`grid h-11 w-11 place-items-center rounded-xl ${received === l.qty_issued ? "bg-forest text-white" : "bg-sand-light text-ink/50"}`} aria-label="مطابق">
              <Check className="h-5 w-5" />
            </button>
            <Stepper size="sm" value={received} onChange={(v) => set(l.id, { qty_received: v })} />
          </div>
        )}
        {mode === "return" && !isCons && <Stepper size="sm" value={returned} max={received} onChange={(v) => set(l.id, { qty_returned: v, qty_lost: Math.max(0, received - v), qty_damaged: 0 })} />}
        {mode === "return" && isCons && <Badge tone="muted">مستهلك — لا يُرجع</Badge>}
        {mode === "verify" && !isCons && <Stepper size="sm" value={l.qty_verified ?? l.qty_returned ?? 0} onChange={(v) => set(l.id, { qty_verified: v })} />}
        {mode === "view" && (l.qty_lost > 0 || l.qty_damaged > 0) && (
          <div className="flex gap-1">{l.qty_lost > 0 && <Badge tone="danger">مفقود {l.qty_lost}</Badge>}{l.qty_damaged > 0 && <Badge tone="desert">تالف {l.qty_damaged}</Badge>}</div>
        )}
      </div>

      {mode === "receive" && received !== l.qty_issued && (
        <input className="input mt-2" placeholder="سبب الفرق (مطلوب)" value={l.receive_note ?? ""} onChange={(e) => set(l.id, { receive_note: e.target.value })} />
      )}
      {mode !== "receive" && l.receive_note && <p className="mt-1 text-xs text-desert">فرق عند الاستلام: {l.receive_note}</p>}

      {mode === "return" && !isCons && shortage > 0 && (
        <div className={`mt-2 space-y-2 rounded-2xl p-3 ${invalid ? "bg-danger/10" : "bg-sand-light"}`}>
          <div className="flex items-center gap-1 text-sm font-semibold text-danger"><AlertTriangle className="h-4 w-4" /> نقص {shortage} — صنّفه:</div>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <span className="flex items-center gap-2">مفقود <Stepper size="sm" value={l.qty_lost ?? 0} max={shortage} onChange={(v) => set(l.id, { qty_lost: v, qty_damaged: shortage - v })} /></span>
            <span className="flex items-center gap-2">تالف <Stepper size="sm" value={l.qty_damaged ?? 0} max={shortage} onChange={(v) => set(l.id, { qty_damaged: v, qty_lost: shortage - v })} /></span>
          </div>
          <input className="input" placeholder="ملاحظة (اختياري)" value={l.return_note ?? ""} onChange={(e) => set(l.id, { return_note: e.target.value })} />
          <label className="btn-ghost btn-sm w-fit cursor-pointer">
            <Camera className="h-4 w-4" /> {preview || l.photo_url ? "تغيير الصورة" : "إرفاق صورة"}
            <input type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => e.target.files?.[0] && onPhoto(e.target.files[0])} />
          </label>
          {(preview || l.photo_url) && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={preview || l.photo_url!} alt="" className="h-24 rounded-xl object-cover" />
          )}
        </div>
      )}

      {mode === "verify" && !isCons && (
        <div className="mt-2 flex flex-wrap items-center gap-3 text-sm">
          <span className="flex items-center gap-2">مفقود <Stepper size="sm" value={l.qty_lost ?? 0} onChange={(v) => set(l.id, { qty_lost: v })} /></span>
          <span className="flex items-center gap-2">تالف <Stepper size="sm" value={l.qty_damaged ?? 0} onChange={(v) => set(l.id, { qty_damaged: v })} /></span>
          {(l.qty_verified ?? l.qty_returned) !== l.qty_returned && (
            <input className="input" placeholder="ملاحظة التصحيح" value={l.verify_note ?? ""} onChange={(e) => set(l.id, { verify_note: e.target.value })} />
          )}
        </div>
      )}
      {mode !== "return" && (l.return_note || l.photo_url) && (
        <div className="mt-1 flex items-center gap-2 text-xs text-muted">
          {l.return_note && <span>📝 {l.return_note}</span>}
          {l.photo_url && <a href={l.photo_url} target="_blank" rel="noreferrer" className="font-semibold text-navy underline">الصورة</a>}
        </div>
      )}
      {mode !== "verify" && l.verify_note && <p className="mt-1 text-xs text-navy">تصحيح المستودع: {l.verify_note}</p>}
    </div>
  );
}

function Signatures({ o }: { o: EquipmentOrder }) {
  const sigs = [
    { label: "توقيع الصرف", v: o.issue_signature },
    { label: "توقيع الاستلام", v: o.receive_signature },
    { label: "توقيع الإرجاع", v: o.return_signature },
  ].filter((s) => s.v);
  if (!sigs.length) return null;
  return (
    <div className="card p-4">
      <h2 className="mb-2 font-bold text-navy">التوقيعات</h2>
      <div className="grid grid-cols-3 gap-2">
        {sigs.map((s) => (
          <div key={s.label} className="text-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={s.v!} alt={s.label} className="h-16 w-full rounded-xl bg-sand-light object-contain" />
            <span className="text-[11px] text-muted">{s.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function AuditTrail({ orderId, lineIds, people }: { orderId: string; lineIds: string[]; people: Profile[] }) {
  const [open, setOpen] = useState(false);
  const log = useCached<{ id: number; entity: string; action: string; user_id: string | null; created_at: string }[]>(
    open ? "audit:" + orderId : null,
    () => sb().from("audit_log").select("id,entity,action,user_id,created_at").in("entity_id", [orderId, ...lineIds]).order("created_at", { ascending: false }).limit(200),
  );
  const label = (a: string, e: string) => {
    const [op, st] = a.split(":");
    if (e === "equipment_orders" && st) return `تغيير الحالة إلى «${STATUS_LABELS[st as keyof typeof STATUS_LABELS] ?? st}»`;
    if (e === "equipment_orders") return op === "insert" ? "إنشاء الطلب" : "تعديل الطلب";
    return op === "insert" ? "إضافة صنف" : op === "delete" ? "حذف صنف" : "تحديث كمية صنف";
  };
  return (
    <div className="card p-4">
      <button className="flex w-full items-center justify-between font-bold text-navy" onClick={() => setOpen((x) => !x)}>
        <span className="flex items-center gap-2"><History className="h-5 w-5" /> سجل العمليات</span>
        <span className="text-sm text-desert">{open ? "إخفاء" : "عرض"}</span>
      </button>
      {open && (log.loading ? <Spinner /> : (
        <ul className="mt-3 space-y-2 text-sm">
          {(log.data ?? []).map((r) => (
            <li key={r.id} className="flex justify-between gap-2 border-b border-sand pb-2">
              <span>{label(r.action, r.entity)} — <b>{people.find((p) => p.id === r.user_id)?.full_name ?? "النظام"}</b></span>
              <span className="shrink-0 text-xs text-muted">{fmtDate(r.created_at, true)}</span>
            </li>
          ))}
        </ul>
      ))}
    </div>
  );
}

/** Shrink a camera photo to ≤1280px JPEG so it uploads quickly on weak signal. */
async function compress(file: File): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 1280 / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((res) => canvas.toBlob((b) => res(b ?? file), "image/jpeg", 0.75));
  } catch {
    return file;
  }
}
