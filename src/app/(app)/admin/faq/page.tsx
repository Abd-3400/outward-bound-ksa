"use client";
import { useState } from "react";
import { Plus, Trash2, Save } from "lucide-react";
import { RoleGate } from "@/components/AppShell";
import { Badge, Field, Modal, PageHeader, useToast } from "@/components/ui";
import { Spinner } from "@/components/brand";
import { useCached } from "@/lib/hooks";
import { sb } from "@/lib/supabase";
import { FAQ_CATEGORIES, FAQ_LABEL } from "@/lib/journey/shared";
import type { Course, CourseFaq } from "@/lib/types";

export default function FaqPage() {
  return (
    <RoleGate roles={["admin"]}>
      <Faq />
    </RoleGate>
  );
}

function Faq() {
  const toast = useToast();
  const courses = useCached<Course[]>("journey:courses", () => sb().from("courses").select("*").neq("status", "archived").order("start_date", { ascending: false }));
  const [scope, setScope] = useState<string>("general");
  const faqs = useCached<CourseFaq[]>("faq:" + scope, () => {
    const q = sb().from("course_faqs").select("*");
    return (scope === "general" ? q.is("course_id", null) : q.eq("course_id", scope)).order("sort_order").order("created_at");
  });
  const [edit, setEdit] = useState<Partial<CourseFaq> | null>(null);

  const save = async () => {
    if (!edit?.question?.trim() || !edit.answer?.trim()) return toast("اكتب السؤال والإجابة", "warn");
    const row = { question: edit.question.trim(), answer: edit.answer.trim(), category: edit.category ?? "other", sort_order: edit.sort_order ?? (faqs.data?.length ?? 0), course_id: scope === "general" ? null : scope };
    const { error } = edit.id ? await sb().from("course_faqs").update(row).eq("id", edit.id) : await sb().from("course_faqs").insert(row);
    if (error) return toast(error.message, "err");
    setEdit(null);
    toast("تم الحفظ ✓");
    void faqs.reload();
  };
  const remove = async (f: CourseFaq) => {
    if (!confirm("حذف هذا السؤال؟")) return;
    const { error } = await sb().from("course_faqs").delete().eq("id", f.id);
    if (error) return toast(error.message, "err");
    void faqs.reload();
  };

  return (
    <div className="space-y-4 pb-10">
      <PageHeader title="الأسئلة الشائعة للمساعد" subtitle="يجيب المساعد الذكي على واتساب من هذه الإجابات فقط" back="/admin/journey"
        actions={<button className="btn-primary btn-sm" onClick={() => setEdit({ category: "what_to_bring" })}><Plus className="h-4 w-4" /> سؤال</button>} />
      <div className="card p-4">
        <Field label="النطاق" hint="الأسئلة العامة تُستخدم لكل الدورات، وأسئلة الدورة تُضاف إليها">
          <select className="input" value={scope} onChange={(e) => setScope(e.target.value)}>
            <option value="general">عام (كل الدورات)</option>
            {(courses.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </Field>
      </div>
      {faqs.loading && !faqs.data && <Spinner />}
      <div className="space-y-2">
        {(faqs.data ?? []).map((f) => (
          <div key={f.id} className="card p-4">
            <div className="flex items-start gap-2">
              <div className="min-w-0 flex-1 cursor-pointer" onClick={() => setEdit(f)}>
                <Badge tone="navy">{FAQ_LABEL[f.category] ?? f.category}</Badge>
                <div className="mt-2 font-semibold">{f.question}</div>
                <p className="mt-1 whitespace-pre-wrap text-sm text-muted">{f.answer}</p>
              </div>
              <button className="rounded-xl p-2 text-danger hover:bg-danger/10" onClick={() => remove(f)} aria-label="حذف"><Trash2 className="h-5 w-5" /></button>
            </div>
          </div>
        ))}
        {faqs.data && !faqs.data.length && <div className="card p-8 text-center text-sm text-muted">لا توجد أسئلة في هذا النطاق بعد.</div>}
      </div>
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? "تعديل السؤال" : "سؤال جديد"} footer={<><button className="btn-primary flex-1" onClick={save}><Save className="h-5 w-5" /> حفظ</button><button className="btn-ghost" onClick={() => setEdit(null)}>إلغاء</button></>}>
        {edit && (
          <div className="grid gap-3">
            <Field label="الموضوع">
              <select className="input" value={edit.category ?? "other"} onChange={(e) => setEdit({ ...edit, category: e.target.value })}>
                {FAQ_CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select>
            </Field>
            <Field label="السؤال"><input className="input" value={edit.question ?? ""} onChange={(e) => setEdit({ ...edit, question: e.target.value })} /></Field>
            <Field label="الإجابة"><textarea className="input min-h-[120px]" value={edit.answer ?? ""} onChange={(e) => setEdit({ ...edit, answer: e.target.value })} /></Field>
            <p className="text-xs text-muted">الأسئلة الصحية والإلغاء والشكاوى تُحوَّل دائمًا لموظف، حتى لو وُجدت لها إجابة.</p>
          </div>
        )}
      </Modal>
    </div>
  );
}
