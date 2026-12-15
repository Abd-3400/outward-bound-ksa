"use client";
import { useState } from "react";
import { Pencil, Plus, Mountain } from "lucide-react";
import { RoleGate } from "@/components/AppShell";
import { useCached } from "@/lib/hooks";
import { sb } from "@/lib/supabase";
import { write } from "@/lib/offline";
import type { Activity } from "@/lib/types";
import { Field, Modal, PageHeader, savedMsg, useToast } from "@/components/ui";
import { Spinner } from "@/components/brand";

const TAGS: Record<string, string> = { wadi: "أودية ومجاري سيول", height: "مرتفعات وتسلق", water: "أنشطة مائية", long_walk: "مسير طويل", exposed: "مكشوف بلا ظل", overnight: "مبيت خارجي" };

export default function ActivitiesPage() {
  return <RoleGate roles={["admin"]}><Activities /></RoleGate>;
}

function Activities() {
  const toast = useToast();
  const acts = useCached<Activity[]>("activities:admin", () => sb().from("activities").select("*").order("sort_order"), { table: "activities", pk: ["id"] });
  const [edit, setEdit] = useState<Partial<Activity> | null>(null);
  if (!acts.data) return <Spinner />;
  const save = async () => {
    if (!edit?.name_ar?.trim()) return toast("أدخل اسم النشاط", "warn");
    try {
      toast(savedMsg(await write({ kind: "upsert", table: "activities", values: { ...edit, id: edit.id ?? crypto.randomUUID(), name_ar: edit.name_ar.trim() } })));
      setEdit(null);
      void acts.reload();
    } catch (e) { toast((e as Error).message, "err"); }
  };
  return (
    <div>
      <PageHeader title="مكتبة الأنشطة" subtitle="تُستخدم في خطة الدورة والتقييم اليومي" back="/"
        actions={<button className="btn-primary btn-sm" onClick={() => setEdit({ name_ar: "", description: "", active: true, sort_order: (acts.data!.length + 1) * 10 })}><Plus className="h-4 w-4" /> نشاط</button>} />
      <div className="grid gap-2 md:grid-cols-2">
        {acts.data.map((a) => (
          <button key={a.id} onClick={() => setEdit(a)} className="card flex items-center gap-3 p-4 text-start">
            <span className="rounded-2xl bg-forest/10 p-2.5 text-forest"><Mountain className="h-5 w-5" /></span>
            <div className="flex-1">
              <div className={`font-semibold ${a.active ? "" : "text-muted line-through"}`}>{a.name_ar}</div>
              {a.description && <div className="text-xs text-muted">{a.description}</div>}
              {!!a.weather_tags?.length && <div className="mt-1 text-[11px] text-navy">الطقس: {a.weather_tags.map((t) => TAGS[t] ?? t).join("، ")}</div>}
            </div>
            <Pencil className="h-4 w-4 text-navy" />
          </button>
        ))}
      </div>
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? "تعديل نشاط" : "نشاط جديد"}
        footer={<><button className="btn-primary flex-1" onClick={save}>حفظ</button><button className="btn-ghost" onClick={() => setEdit(null)}>إلغاء</button></>}>
        {edit && (
          <div className="space-y-3">
            <Field label="اسم النشاط"><input className="input" value={edit.name_ar ?? ""} onChange={(e) => setEdit({ ...edit, name_ar: e.target.value })} /></Field>
            <Field label="وصف مختصر"><textarea className="input" value={edit.description ?? ""} onChange={(e) => setEdit({ ...edit, description: e.target.value })} /></Field>
            <Field label="الترتيب"><input className="input" type="number" value={edit.sort_order ?? 0} onChange={(e) => setEdit({ ...edit, sort_order: Number(e.target.value) })} /></Field>
            <Field label="حساسية الطقس (تحدد أي قواعد الطقس تنطبق على النشاط)">
              <div className="flex flex-wrap gap-2">
                {Object.entries(TAGS).map(([k, l]) => {
                  const on = (edit.weather_tags ?? []).includes(k);
                  return <button key={k} type="button" onClick={() => setEdit({ ...edit, weather_tags: on ? (edit.weather_tags ?? []).filter((x) => x !== k) : [...(edit.weather_tags ?? []), k] })}
                    className={`rounded-full px-3 py-1 text-xs font-bold ${on ? "bg-navy text-white" : "bg-sand-light text-ink/70"}`}>{l}</button>;
                })}
              </div>
            </Field>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-5 w-5" checked={edit.active ?? true} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} /> نشاط فعّال</label>
          </div>
        )}
      </Modal>
    </div>
  );
}
