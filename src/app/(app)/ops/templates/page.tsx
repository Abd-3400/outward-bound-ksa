"use client";
import { useState } from "react";
import { Copy, Plus, RefreshCw, ShieldAlert } from "lucide-react";
import { sb } from "@/lib/supabase";
import { likeQ, useLoad, useOps } from "@/lib/ops/data";
import type { Priority, TaskTemplate } from "@/lib/ops/types";
import { PHASES, PRIORITY } from "@/lib/ops/labels";
import { Field, Modal, PageHeader, useToast } from "@/components/ui";
import { Spinner } from "@/components/brand";
import { Confirm, Crumbs, Empty, Pick, Pill, SearchBox, Tabs } from "@/components/ops/ui";
import { ReadinessTemplates } from "@/components/ops/ReadinessTemplates";

const SCOPE: Record<TaskTemplate["applies_to"], string> = { project: "المشروع", program: "البرنامج", course: "الكورس", development: "مبادرة تطوير" };

export default function TemplatesPage() {
  const [kind, setKind] = useState<"tasks" | "readiness">("tasks");
  return (
    <div className="space-y-4">
      <Crumbs items={[{ label: "التشغيل", href: "/ops" }, { label: "القوالب" }]} />
      <Tabs value={kind} onChange={setKind} tabs={[{ key: "tasks", label: "قوالب المهام" }, { key: "readiness", label: "قائمة الجاهزية القياسية" }]} />
      {kind === "tasks" ? <TaskTemplates /> : <ReadinessTemplates />}
    </div>
  );
}

function TaskTemplates() {
  const ops = useOps();
  const toast = useToast();
  const manage = ops.can("templates.manage");
  const [set, setSet] = useState("standard");
  const [scope, setScope] = useState("");
  const [dept, setDept] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [inactive, setInactive] = useState(false);
  const [edit, setEdit] = useState<Partial<TaskTemplate> | null>(null);
  const [copyTo, setCopyTo] = useState<string | null>(null);
  const sets = useLoad<{ template_set: string }[]>(() => sb().from("task_templates").select("template_set").limit(2000), []);
  const list = useLoad<TaskTemplate[]>(() => {
    let x = sb().from("task_templates").select("*").eq("template_set", set);
    if (scope) x = x.eq("applies_to", scope);
    if (dept) x = x.eq("department_id", dept);
    if (!inactive) x = x.eq("active", true);
    if (q.trim()) x = x.ilike("default_title", likeQ(q));
    return x.order("applies_to").order("sort_order").order("default_title");
  }, [set, scope, dept, q, inactive]);
  const setNames = [...new Set((sets.data ?? []).map((s) => s.template_set))].sort();
  const save = async () => {
    if (!edit?.default_title?.trim() || !edit.department_id) return toast("العنوان والقسم مطلوبان", "warn");
    const v = {
      template_set: edit.template_set ?? set, template_name: edit.template_name || edit.default_title, applies_to: edit.applies_to ?? "course", phase: edit.phase ?? "preparation",
      department_id: edit.department_id, job_title_id: edit.job_title_id || null, default_title: edit.default_title.trim(), description: edit.description || null,
      default_priority: edit.default_priority ?? "medium", relative_due_days: edit.relative_due_days ?? null, relative_to: edit.relative_to ?? "start",
      default_weight: edit.default_weight ?? 1, is_mandatory: edit.is_mandatory ?? true, is_safety_critical: !!edit.is_safety_critical, sort_order: edit.sort_order ?? 100,
      checklist_json: edit.checklist_json ?? [], active: edit.active ?? true,
    };
    const { error } = edit.id ? await sb().from("task_templates").update(v).eq("id", edit.id) : await sb().from("task_templates").insert(v);
    if (error) return toast(error.message.includes("duplicate") ? "يوجد قالب بنفس العنوان في هذه المجموعة" : error.message, "err");
    setEdit(null); toast("تم حفظ القالب ✓ — المهام المولدة سابقًا لا تتغير إلا بالمزامنة"); void list.reload();
  };
  const sync = async (t: TaskTemplate) => {
    const { data, error } = await sb().rpc("sync_template_tasks", { p_template: t.id });
    if (error) return toast(error.message, "err");
    toast(`حُدّثت ${data ?? 0} مهمة لم تبدأ بعد`);
  };
  const copy = async () => {
    if (!copyTo?.trim()) return;
    const { data, error } = await sb().rpc("copy_template_set", { p_src: set, p_dst: copyTo.trim() });
    if (error) return toast(error.message, "err");
    toast(`نُسخ ${data} قالبًا إلى «${copyTo}» ✓`); setCopyTo(null); void sets.reload(); setSet(copyTo.trim());
  };
  return (
    <div className="space-y-4">
      <PageHeader title="قوالب المهام والجاهزية" subtitle="القوائم القياسية التي تولّد مهام المشاريع والكورسات لكل قسم"
        actions={manage && <div className="flex gap-2">
          <button className="btn-ghost btn-sm" onClick={() => setCopyTo(`${set}-copy`)}><Copy className="h-4 w-4" /> نسخ المجموعة</button>
          <button className="btn-primary btn-sm" onClick={() => setEdit({ applies_to: (scope || "course") as TaskTemplate["applies_to"], department_id: dept ?? undefined, template_set: set })}><Plus className="h-4 w-4" /> قالب</button>
        </div>} />
      <div className="card grid gap-2 p-3 sm:grid-cols-5">
        <select className="input" value={set} onChange={(e) => setSet(e.target.value)} aria-label="المجموعة">{(setNames.length ? setNames : ["standard"]).map((s) => <option key={s} value={s}>{s === "standard" ? "القياسية (standard)" : s}</option>)}</select>
        <select className="input" value={scope} onChange={(e) => setScope(e.target.value)} aria-label="المستوى"><option value="">كل المستويات</option>{Object.entries(SCOPE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <Pick value={dept} onChange={setDept} options={ops.departments.map((d) => ({ id: d.id, label: d.name_ar }))} empty="كل الأقسام" />
        <SearchBox value={q} onChange={setQ} placeholder="بحث في العناوين" />
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={inactive} onChange={(e) => setInactive(e.target.checked)} /> إظهار غير النشطة</label>
      </div>
      {!list.data ? <Spinner /> : !list.data.length ? <Empty title="لا توجد قوالب مطابقة" /> : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[900px] text-sm">
            <thead className="bg-sand/60 text-xs text-ink/70"><tr><th className="p-3 text-start">المهمة</th><th className="p-3">المستوى</th><th className="p-3">المرحلة</th><th className="p-3 text-start">القسم / المسمى</th><th className="p-3">الاستحقاق</th><th className="p-3">الأولوية</th><th className="p-3">الوزن</th><th className="p-3">الإصدار</th><th className="p-3" /></tr></thead>
            <tbody className="divide-y divide-sand">
              {list.data.map((t) => (
                <tr key={t.id} className={t.active ? "" : "opacity-50"}>
                  <td className="p-3"><div className="flex items-center gap-1 font-semibold">{t.is_safety_critical && <ShieldAlert className="h-4 w-4 text-desert" aria-label="سلامة حرجة" />}{t.default_title}</div>{t.checklist_json?.length > 0 && <div className="text-[11px] text-muted">{t.checklist_json.length} بنود تحقق</div>}</td>
                  <td className="p-3 text-center text-xs">{SCOPE[t.applies_to]}</td>
                  <td className="p-3 text-center text-xs">{PHASES[t.phase] ?? t.phase}</td>
                  <td className="p-3 text-xs">{ops.dept(t.department_id)}<div className="text-muted">{t.job_title_id ? ops.title(t.job_title_id) : "—"}</div></td>
                  <td className="p-3 text-center text-xs">{t.relative_due_days == null ? "—" : `${t.relative_due_days > 0 ? "+" : ""}${t.relative_due_days} يوم من ${t.relative_to === "end" ? "النهاية" : "البداية"}`}</td>
                  <td className="p-3 text-center"><Pill map={PRIORITY} value={t.default_priority} /></td>
                  <td className="p-3 text-center">{t.default_weight}</td>
                  <td className="p-3 text-center text-xs">v{t.version}</td>
                  <td className="p-3 text-end whitespace-nowrap">{manage && <>
                    <button className="btn-ghost btn-sm" onClick={() => setEdit(t)}>تعديل</button>
                    {t.version > 1 && <Confirm label="مزامنة" message="تطبيق الإصدار الحالي على المهام المولدة من هذا القالب التي لم تبدأ بعد؟ المهام الجارية والمكتملة لا تتغير." onConfirm={() => sync(t)}><RefreshCw className="h-4 w-4" /></Confirm>}
                  </>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? `تعديل قالب (v${edit.version})` : "قالب جديد"} footer={<><button className="btn-primary flex-1" onClick={save}>حفظ</button><button className="btn-ghost" onClick={() => setEdit(null)}>إلغاء</button></>}>
        {edit && (
          <div className="grid gap-3">
            <Field label="عنوان المهمة"><input className="input" value={edit.default_title ?? ""} onChange={(e) => setEdit({ ...edit, default_title: e.target.value })} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="المستوى"><select className="input" value={edit.applies_to ?? "course"} onChange={(e) => setEdit({ ...edit, applies_to: e.target.value as TaskTemplate["applies_to"] })}>{Object.entries(SCOPE).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
              <Field label="المرحلة"><select className="input" value={edit.phase ?? "preparation"} onChange={(e) => setEdit({ ...edit, phase: e.target.value })}>{Object.entries(PHASES).filter(([k]) => k !== "execution").map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="القسم"><Pick value={edit.department_id} onChange={(v) => setEdit({ ...edit, department_id: v ?? undefined, job_title_id: null })} options={ops.departments.map((d) => ({ id: d.id, label: d.name_ar }))} /></Field>
              <Field label="المسمى المسؤول"><Pick value={edit.job_title_id} onChange={(v) => setEdit({ ...edit, job_title_id: v })} options={ops.titles.filter((t) => t.department_id === edit.department_id).map((t) => ({ id: t.id, label: t.name_ar }))} /></Field>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <Field label="أيام نسبية"><input type="number" className="input" value={edit.relative_due_days ?? ""} onChange={(e) => setEdit({ ...edit, relative_due_days: e.target.value === "" ? null : Number(e.target.value) })} placeholder="-14" /></Field>
              <Field label="نسبة إلى"><select className="input" value={edit.relative_to ?? "start"} onChange={(e) => setEdit({ ...edit, relative_to: e.target.value as "start" | "end" })}><option value="start">البداية</option><option value="end">النهاية</option></select></Field>
              <Field label="الوزن"><input type="number" min={0.1} step={0.1} className="input" value={edit.default_weight ?? 1} onChange={(e) => setEdit({ ...edit, default_weight: Number(e.target.value) })} /></Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="الأولوية"><select className="input" value={edit.default_priority ?? "medium"} onChange={(e) => setEdit({ ...edit, default_priority: e.target.value as Priority })}>{(Object.keys(PRIORITY) as Priority[]).map((k) => <option key={k} value={k}>{PRIORITY[k].label}</option>)}</select></Field>
              <Field label="الترتيب"><input type="number" className="input" value={edit.sort_order ?? 100} onChange={(e) => setEdit({ ...edit, sort_order: Number(e.target.value) })} /></Field>
            </div>
            <Field label="الوصف"><textarea className="input" value={edit.description ?? ""} onChange={(e) => setEdit({ ...edit, description: e.target.value })} /></Field>
            <Field label="بنود التحقق (سطر لكل بند)"><textarea className="input" rows={3} value={(edit.checklist_json ?? []).join("\n")} onChange={(e) => setEdit({ ...edit, checklist_json: e.target.value.split("\n").map((s) => s.trim()).filter(Boolean) })} /></Field>
            <div className="flex flex-wrap gap-4 text-sm">
              <label className="flex items-center gap-2"><input type="checkbox" checked={!!edit.is_safety_critical} onChange={(e) => setEdit({ ...edit, is_safety_critical: e.target.checked })} /> سلامة حرجة</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={edit.is_mandatory ?? true} onChange={(e) => setEdit({ ...edit, is_mandatory: e.target.checked })} /> إلزامية</label>
              <label className="flex items-center gap-2"><input type="checkbox" checked={edit.active ?? true} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} /> نشط</label>
            </div>
          </div>
        )}
      </Modal>
      <Modal open={copyTo !== null} onClose={() => setCopyTo(null)} title={`نسخ مجموعة «${set}»`} footer={<><button className="btn-primary flex-1" onClick={copy}>نسخ</button><button className="btn-ghost" onClick={() => setCopyTo(null)}>إلغاء</button></>}>
        <Field label="اسم المجموعة الجديدة (بالإنجليزية بدون مسافات)"><input className="input" dir="ltr" value={copyTo ?? ""} onChange={(e) => setCopyTo(e.target.value.replace(/\s+/g, "-"))} /></Field>
        <p className="mt-2 text-xs text-muted">مفيد لتكييف القوائم لنوع كورس معين دون المساس بالقياسية. التوليد يستخدم المجموعة القياسية افتراضيًا.</p>
      </Modal>
    </div>
  );
}
