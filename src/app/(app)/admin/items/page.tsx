"use client";
import { useState } from "react";
import { Pencil, Plus } from "lucide-react";
import { RoleGate } from "@/components/AppShell";
import { useCached } from "@/lib/hooks";
import { sb } from "@/lib/supabase";
import { write } from "@/lib/offline";
import type { Item, ItemCategory, QtyRule } from "@/lib/types";
import { CATEGORY_LABELS, RULE_LABELS } from "@/lib/constants";
import { Badge, Field, Modal, PageHeader, Stepper, savedMsg, useToast } from "@/components/ui";
import { Spinner } from "@/components/brand";

const EMPTY: Partial<Item> = { name_ar: "", name_en: "", category: "group", rule_type: "per_team", rule_value: 1, total_stock: 0, low_stock_threshold: 5, sort_order: 100, active: true };

export default function ItemsPage() {
  return <RoleGate roles={["admin", "warehouse"]}><Items /></RoleGate>;
}

function ruleText(i: Pick<Item, "rule_type" | "rule_value">) {
  switch (i.rule_type) {
    case "per_participant": return i.rule_value == 1 ? "1 لكل مشارك" : `${i.rule_value} لكل مشارك`;
    case "per_team": return `${i.rule_value} لكل فريق`;
    case "per_x_participants": return `1 لكل ${i.rule_value} مشاركين`;
    case "fixed": return `${i.rule_value} ثابت`;
  }
}

function Items() {
  const toast = useToast();
  const items = useCached<Item[]>("items:admin", () => sb().from("items").select("*").order("sort_order"), { table: "items", pk: ["id"] });
  const [edit, setEdit] = useState<Partial<Item> | null>(null);
  if (!items.data) return <Spinner />;

  const save = async () => {
    if (!edit?.name_ar?.trim()) return toast("أدخل اسم الصنف", "warn");
    const values = { ...edit, id: edit.id ?? crypto.randomUUID(), name_ar: edit.name_ar.trim() };
    delete (values as Partial<Item>).out_qty;
    try {
      toast(savedMsg(await write({ kind: "upsert", table: "items", values })));
      setEdit(null);
      void items.reload();
    } catch (e) { toast((e as Error).message, "err"); }
  };

  return (
    <div>
      <PageHeader title="الأصناف وقواعد الكميات" back="/stock" actions={<button className="btn-primary btn-sm" onClick={() => setEdit({ ...EMPTY })}><Plus className="h-4 w-4" /> صنف</button>} />
      {(["individual", "group", "consumable"] as ItemCategory[]).map((cat) => (
        <div key={cat} className="card mb-4 p-4">
          <h2 className="mb-2 font-bold text-navy">{CATEGORY_LABELS[cat]}</h2>
          <div className="divide-y divide-sand">
            {items.data!.filter((i) => i.category === cat).map((i) => (
              <button key={i.id} onClick={() => setEdit(i)} className="flex w-full items-center justify-between gap-2 py-3 text-start">
                <div>
                  <div className={`font-semibold ${i.active ? "" : "text-muted line-through"}`}>{i.name_ar}</div>
                  <div className="text-xs text-muted">{ruleText(i)} · المخزون {i.total_stock} · تنبيه عند {i.low_stock_threshold}</div>
                </div>
                <Pencil className="h-4 w-4 text-navy" />
              </button>
            ))}
          </div>
        </div>
      ))}
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? "تعديل صنف" : "صنف جديد"}
        footer={<><button className="btn-primary flex-1" onClick={save}>حفظ</button><button className="btn-ghost" onClick={() => setEdit(null)}>إلغاء</button></>}>
        {edit && (
          <div className="space-y-3">
            <Field label="الاسم بالعربية"><input className="input" value={edit.name_ar ?? ""} onChange={(e) => setEdit({ ...edit, name_ar: e.target.value })} /></Field>
            <Field label="الاسم بالإنجليزية (اختياري)"><input className="input" dir="ltr" value={edit.name_en ?? ""} onChange={(e) => setEdit({ ...edit, name_en: e.target.value })} /></Field>
            <Field label="النوع">
              <select className="input" value={edit.category} onChange={(e) => setEdit({ ...edit, category: e.target.value as ItemCategory })}>
                {Object.entries(CATEGORY_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="قاعدة الكمية">
                <select className="input" value={edit.rule_type} onChange={(e) => setEdit({ ...edit, rule_type: e.target.value as QtyRule })}>
                  {Object.entries(RULE_LABELS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
              </Field>
              <Field label={edit.rule_type === "per_x_participants" ? "X (عدد المشاركين)" : "القيمة"}>
                <input className="input" type="number" min={0} step="0.5" value={edit.rule_value ?? 1} onChange={(e) => setEdit({ ...edit, rule_value: Number(e.target.value) })} />
              </Field>
            </div>
            <p className="text-xs text-muted">مثال: {ruleText({ rule_type: edit.rule_type!, rule_value: edit.rule_value ?? 1 })}</p>
            <div className="grid grid-cols-2 gap-3">
              <Field label="إجمالي المخزون"><Stepper size="sm" value={edit.total_stock ?? 0} onChange={(v) => setEdit({ ...edit, total_stock: v })} /></Field>
              <Field label="حد التنبيه"><Stepper size="sm" value={edit.low_stock_threshold ?? 0} onChange={(v) => setEdit({ ...edit, low_stock_threshold: v })} /></Field>
            </div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-5 w-5" checked={edit.active ?? true} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} /> صنف فعّال</label>
            {!edit.active && <Badge tone="muted">لن يظهر في طلبات الصرف الجديدة</Badge>}
          </div>
        )}
      </Modal>
    </div>
  );
}
