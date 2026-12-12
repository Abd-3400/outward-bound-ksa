"use client";
import { useState } from "react";
import { Plus, ShieldAlert } from "lucide-react";
import { sb } from "@/lib/supabase";
import { useLoad, useOps } from "@/lib/ops/data";
import type { ReadinessCategory, ReadinessTemplate } from "@/lib/ops/types";
import { Field, Modal, useToast } from "@/components/ui";
import { Spinner } from "@/components/brand";
import { Empty, Pick } from "./ui";

/** Standard readiness checklist (spec §4.5) and its categories. Changes apply to checklists generated afterwards. */
export function ReadinessTemplates() {
  const ops = useOps();
  const toast = useToast();
  const manage = ops.can("templates.manage");
  const [edit, setEdit] = useState<Partial<ReadinessTemplate> | null>(null);
  const [cat, setCat] = useState<Partial<ReadinessCategory> | null>(null);
  const cats = useLoad<ReadinessCategory[]>(() => sb().from("readiness_categories").select("*").order("sort_order"), []);
  const list = useLoad<ReadinessTemplate[]>(() => sb().from("readiness_item_templates").select("*").eq("template_set", "standard").order("sort_order"), []);
  if (!cats.data || !list.data) return <Spinner />;
  const save = async () => {
    if (!edit?.title?.trim() || !edit.category_id) return toast("الفئة والعنوان مطلوبان", "warn");
    const v = { template_set: "standard", category_id: edit.category_id, title: edit.title.trim(), description: edit.description || null, department_id: edit.department_id || null,
      job_title_id: edit.job_title_id || null, is_critical: !!edit.is_critical, relative_due_days: edit.relative_due_days ?? null, sort_order: edit.sort_order ?? 100, active: edit.active ?? true };
    const { error } = edit.id ? await sb().from("readiness_item_templates").update(v).eq("id", edit.id) : await sb().from("readiness_item_templates").insert(v);
    if (error) return toast(error.message.includes("duplicate") ? "يوجد بند بنفس العنوان" : error.message, "err");
    setEdit(null); void list.reload();
  };
  const saveCat = async () => {
    if (!cat?.code?.trim() || !cat.name_ar?.trim() || !cat.name_en?.trim()) return toast("الرمز والاسمان مطلوبة", "warn");
    const v = { code: cat.code.trim().toUpperCase(), name_ar: cat.name_ar.trim(), name_en: cat.name_en.trim(), default_department_id: cat.default_department_id || null, sort_order: cat.sort_order ?? cats.data!.length + 1, is_active: cat.is_active ?? true };
    const { error } = cat.id ? await sb().from("readiness_categories").update(v).eq("id", cat.id) : await sb().from("readiness_categories").insert(v);
    if (error) return toast(error.message, "err");
    setCat(null); void cats.reload();
  };
  return (
    <div className="space-y-3">
      <p className="text-xs text-muted">التعديلات تُطبق على قوائم الجاهزية التي تُنشأ لاحقًا، ولا تغيّر قوائم الكورسات الحالية. البند «الحرج» يمنع قرار GO حتى يكتمل.</p>
      {manage && <div className="flex gap-2"><button className="btn-ghost btn-sm" onClick={() => setCat({})}><Plus className="h-4 w-4" /> فئة</button><button className="btn-primary btn-sm" onClick={() => setEdit({})}><Plus className="h-4 w-4" /> بند</button></div>}
      {!list.data.length && <Empty title="لا توجد بنود" />}
      {cats.data.map((c) => (
        <div key={c.id} className={`card p-3 ${c.is_active ? "" : "opacity-50"}`}>
          <div className="mb-1 flex items-center gap-2"><b className="text-sm text-navy">{c.name_ar}</b><span className="text-xs text-muted">{c.name_en} · {c.default_department_id ? ops.dept(c.default_department_id) : "—"}</span>
            {manage && <button className="btn-ghost btn-sm ms-auto" onClick={() => setCat(c)}>تعديل الفئة</button>}</div>
          <ul className="divide-y divide-sand text-sm">
            {list.data!.filter((t) => t.category_id === c.id).map((t) => (
              <li key={t.id} className={`flex items-center gap-2 py-1.5 ${t.active ? "" : "opacity-50"}`}>
                {t.is_critical && <ShieldAlert className="h-4 w-4 text-danger" aria-label="حرج" />}<span>{t.title}</span>
                <span className="text-xs text-muted">{t.relative_due_days != null ? `${t.relative_due_days} يوم من البداية` : ""}{t.department_id ? ` · ${ops.dept(t.department_id)}` : ""}</span>
                {manage && <button className="btn-ghost btn-sm ms-auto" onClick={() => setEdit(t)}>تعديل</button>}
              </li>
            ))}
          </ul>
        </div>
      ))}
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? "تعديل بند" : "بند جاهزية قياسي"} footer={<><button className="btn-primary flex-1" onClick={save}>حفظ</button><button className="btn-ghost" onClick={() => setEdit(null)}>إلغاء</button></>}>
        {edit && <div className="grid gap-3">
          <Field label="الفئة"><Pick value={edit.category_id} onChange={(v) => setEdit({ ...edit, category_id: v ?? undefined })} options={cats.data.map((c) => ({ id: c.id, label: c.name_ar }))} /></Field>
          <Field label="البند"><input className="input" value={edit.title ?? ""} onChange={(e) => setEdit({ ...edit, title: e.target.value })} /></Field>
          <Field label="الوصف"><textarea className="input" value={edit.description ?? ""} onChange={(e) => setEdit({ ...edit, description: e.target.value })} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="القسم (افتراضي: قسم الفئة)"><Pick value={edit.department_id} onChange={(v) => setEdit({ ...edit, department_id: v, job_title_id: null })} options={ops.departments.map((d) => ({ id: d.id, label: d.name_ar }))} /></Field>
            <Field label="المسمى"><Pick value={edit.job_title_id} onChange={(v) => setEdit({ ...edit, job_title_id: v })} options={ops.titles.filter((t) => !edit.department_id || t.department_id === edit.department_id).map((t) => ({ id: t.id, label: t.name_ar }))} /></Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="الاستحقاق (أيام من البداية، سالب = قبل)"><input type="number" className="input" value={edit.relative_due_days ?? ""} onChange={(e) => setEdit({ ...edit, relative_due_days: e.target.value === "" ? null : Number(e.target.value) })} /></Field>
            <Field label="الترتيب"><input type="number" className="input" value={edit.sort_order ?? 100} onChange={(e) => setEdit({ ...edit, sort_order: Number(e.target.value) })} /></Field>
          </div>
          <div className="flex gap-4 text-sm">
            <label className="flex items-center gap-2"><input type="checkbox" checked={!!edit.is_critical} onChange={(e) => setEdit({ ...edit, is_critical: e.target.checked })} /> حرج للسلامة</label>
            <label className="flex items-center gap-2"><input type="checkbox" checked={edit.active ?? true} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} /> نشط</label>
          </div>
        </div>}
      </Modal>
      <Modal open={!!cat} onClose={() => setCat(null)} title={cat?.id ? "تعديل فئة" : "فئة جاهزية"} footer={<><button className="btn-primary flex-1" onClick={saveCat}>حفظ</button><button className="btn-ghost" onClick={() => setCat(null)}>إلغاء</button></>}>
        {cat && <div className="grid gap-3">
          <Field label="الرمز"><input className="input" dir="ltr" value={cat.code ?? ""} onChange={(e) => setCat({ ...cat, code: e.target.value })} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="الاسم بالعربية"><input className="input" value={cat.name_ar ?? ""} onChange={(e) => setCat({ ...cat, name_ar: e.target.value })} /></Field>
            <Field label="الاسم بالإنجليزية"><input className="input" dir="ltr" value={cat.name_en ?? ""} onChange={(e) => setCat({ ...cat, name_en: e.target.value })} /></Field>
          </div>
          <Field label="القسم الافتراضي"><Pick value={cat.default_department_id} onChange={(v) => setCat({ ...cat, default_department_id: v })} options={ops.departments.map((d) => ({ id: d.id, label: d.name_ar }))} /></Field>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={cat.is_active ?? true} onChange={(e) => setCat({ ...cat, is_active: e.target.checked })} /> نشطة</label>
        </div>}
      </Modal>
    </div>
  );
}
