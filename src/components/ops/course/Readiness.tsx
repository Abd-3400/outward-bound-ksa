"use client";
import { useState } from "react";
import { AlertTriangle, Plus, ShieldAlert, Wand2 } from "lucide-react";
import { sb } from "@/lib/supabase";
import { useAuth } from "@/lib/auth";
import { useLoad, useOps } from "@/lib/ops/data";
import type { CourseReadiness, ReadinessCategory, ReadinessCheck, ReadinessStatus } from "@/lib/ops/types";
import { READINESS, todayRiyadh } from "@/lib/ops/labels";
import { Field, Modal, useToast } from "@/components/ui";
import { Spinner } from "@/components/brand";
import { Confirm, Empty, Pick, Pill, Progress, fmtD, fmtDT } from "../ui";

/** Course readiness checklist by category. % = ready ÷ (all − not applicable); critical items gate GO separately. */
export function Readiness({ courseId, onChange }: { courseId: string; onChange?: () => void }) {
  const ops = useOps();
  const toast = useToast();
  const { profile } = useAuth();
  const me = profile?.id ?? "";
  const manage = ops.can("readiness.manage");
  const [edit, setEdit] = useState<Partial<ReadinessCheck> | null>(null);
  const [only, setOnly] = useState<"" | "open" | "critical" | "mine">("");
  const cats = useLoad<ReadinessCategory[]>(() => sb().from("readiness_categories").select("*").order("sort_order"), []);
  const items = useLoad<ReadinessCheck[]>(() => sb().from("course_readiness_checks").select("*").eq("course_id", courseId).order("sort_order").order("item_title"), [courseId]);
  const sum = useLoad<CourseReadiness>(() => sb().from("course_readiness_v").select("*").eq("course_id", courseId).maybeSingle(), [courseId]);
  if (!items.data || !cats.data) return <Spinner />;
  const reload = () => { void items.reload(); void sum.reload(); onChange?.(); };
  const today = todayRiyadh();
  const canUpdate = (r: ReadinessCheck) => manage || r.responsible_user_id === me;
  const setStatus = async (r: ReadinessCheck, status: ReadinessStatus) => {
    let comments = r.comments;
    if (r.is_critical && status === "not_applicable") {
      comments = prompt("سبب اعتبار البند الحرج غير منطبق (إلزامي)", r.comments ?? "") ?? "";
      if (comments.trim().length < 5) return toast("السبب مطلوب", "warn");
    }
    const { error } = await sb().from("course_readiness_checks").update({ status, comments }).eq("id", r.id);
    if (error) return toast(error.message, "err");
    reload();
  };
  const gen = async () => {
    const { data, error } = await sb().rpc("generate_readiness", { p_course: courseId });
    if (error) return toast(error.message, "err");
    toast(data ? `أُضيف ${data} بندًا من القائمة القياسية ✓` : "كل البنود القياسية موجودة"); reload();
  };
  const save = async () => {
    if (!edit?.item_title?.trim() || !edit.category_id) return toast("الفئة والعنوان مطلوبان", "warn");
    const full = {
      course_id: courseId, category_id: edit.category_id, item_title: edit.item_title.trim(), requirement_description: edit.requirement_description || null,
      responsible_department_id: edit.responsible_department_id || null, responsible_role_id: edit.responsible_role_id || null, responsible_user_id: edit.responsible_user_id || null,
      is_critical: !!edit.is_critical, due_date: edit.due_date || null, status: edit.status ?? "not_ready", evidence_note: edit.evidence_note || null, comments: edit.comments || null,
    };
    const v = manage ? full : { status: full.status, evidence_note: full.evidence_note, comments: full.comments };
    const { error } = edit.id ? await sb().from("course_readiness_checks").update(v).eq("id", edit.id) : await sb().from("course_readiness_checks").insert(full);
    if (error) return toast(error.message, "err");
    setEdit(null); toast("تم الحفظ ✓"); reload();
  };
  const del = async (r: ReadinessCheck) => { const { error } = await sb().from("course_readiness_checks").delete().eq("id", r.id); if (error) toast(error.message, "err"); else reload(); };
  const s = sum.data;
  const pct = s && s.total_items - s.na_items > 0 ? Math.round((1000 * s.ready_items) / (s.total_items - s.na_items)) / 10 : 0;
  const critical = items.data.filter((r) => r.is_critical && !["ready", "not_applicable"].includes(r.status));
  const shown = items.data.filter((r) => only === "" || (only === "open" && !["ready", "not_applicable"].includes(r.status)) || (only === "critical" && r.is_critical) || (only === "mine" && r.responsible_user_id === me));
  const owner = (r: ReadinessCheck) => [r.responsible_department_id && ops.dept(r.responsible_department_id), r.responsible_role_id && ops.title(r.responsible_role_id), r.responsible_user_id && ops.person(r.responsible_user_id)].filter(Boolean).join(" · ") || "غير محدد";

  return (
    <div className="space-y-4">
      <div className="grid gap-3 md:grid-cols-3">
        <div className="card p-4 md:col-span-2">
          <div className="mb-2 flex items-center justify-between text-sm"><b>نسبة الجاهزية</b><span className="text-xs text-muted">الجاهز ÷ (الكل − غير المنطبق) · الجزئي لا يُحتسب</span></div>
          <Progress value={pct} />
          {s && <div className="mt-2 flex flex-wrap gap-3 text-xs text-muted"><span>{s.ready_items} جاهز</span><span>{s.partial_items} جزئي</span><span>{s.not_ready_items} غير جاهز</span><span>{s.na_items} غير منطبق</span>{s.overdue_items > 0 && <span className="font-bold text-danger">{s.overdue_items} متأخر</span>}</div>}
        </div>
        <div className={`card p-4 ${critical.length ? "border-danger/40 bg-danger/5" : "border-forest/30 bg-forest/5"}`}>
          <div className="flex items-center gap-2 text-sm font-bold"><ShieldAlert className={`h-5 w-5 ${critical.length ? "text-danger" : "text-forest"}`} /> عناصر السلامة الحرجة</div>
          <div className={`mt-1 text-3xl font-bold ${critical.length ? "text-danger" : "text-forest"}`}>{critical.length}</div>
          <div className="text-xs text-muted">{critical.length ? "مفتوحة — قرار GO ممنوع حتى تكتمل" : "مكتملة"}</div>
        </div>
      </div>
      {critical.length > 0 && (
        <div className="card border-danger/30 p-3 text-sm">
          <div className="mb-1 flex items-center gap-1 font-bold text-danger"><AlertTriangle className="h-4 w-4" /> بنود حرجة غير مكتملة ومالكوها</div>
          <ul className="space-y-1">{critical.map((r) => <li key={r.id} className="flex flex-wrap gap-2"><b>{r.item_title}</b><Pill map={READINESS} value={r.status} /><span className="text-xs text-muted">{owner(r)} · {fmtD(r.due_date)}</span></li>)}</ul>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <select className="input h-9 w-auto text-sm" value={only} onChange={(e) => setOnly(e.target.value as typeof only)} aria-label="تصفية">
          <option value="">كل البنود</option><option value="open">غير المكتملة</option><option value="critical">الحرجة</option><option value="mine">المسندة لي</option>
        </select>
        <div className="ms-auto flex gap-2">
          {manage && <Confirm label="القائمة القياسية" message="إضافة بنود الجاهزية القياسية (9 فئات) بتواريخ نسبية لبداية الكورس، دون تكرار." onConfirm={gen}><Wand2 className="h-4 w-4" /> القائمة القياسية</Confirm>}
          {manage && <button className="btn-primary btn-sm" onClick={() => setEdit({ status: "not_ready" })}><Plus className="h-4 w-4" /> بند</button>}
        </div>
      </div>
      {!items.data.length ? <Empty title="لا توجد بنود جاهزية" hint={manage ? "ابدأ بالقائمة القياسية ثم عدّلها حسب الكورس." : "لم تُنشأ قائمة الجاهزية بعد."} /> :
        cats.data.map((c) => {
          const rows = shown.filter((r) => r.category_id === c.id);
          if (!rows.length) return null;
          const all = items.data!.filter((r) => r.category_id === c.id && r.status !== "not_applicable");
          return (
            <div key={c.id} className="card p-3">
              <div className="mb-2 flex items-center gap-2"><h3 className="text-sm font-bold text-navy">{c.name_ar}</h3><span className="text-xs text-muted">{all.filter((r) => r.status === "ready").length}/{all.length}</span></div>
              <div className="divide-y divide-sand">
                {rows.map((r) => {
                  const late = r.due_date && r.due_date < today && !["ready", "not_applicable"].includes(r.status);
                  return (
                    <div key={r.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1 font-semibold">{r.is_critical && <ShieldAlert className="h-4 w-4 shrink-0 text-danger" aria-label="حرج للسلامة" />}{r.item_title}</div>
                        <div className="text-[11px] text-muted">{owner(r)} · الاستحقاق <span className={late ? "font-bold text-danger" : ""}>{fmtD(r.due_date)}</span>{r.checked_at && ` · آخر تحديث ${ops.person(r.checked_by)} ${fmtDT(r.checked_at)}`}</div>
                        {(r.evidence_note || r.comments) && <div className="text-[11px] text-ink/70">{r.evidence_note && `الدليل: ${r.evidence_note}`}{r.evidence_note && r.comments && " · "}{r.comments}</div>}
                      </div>
                      {canUpdate(r) ? (
                        <select className="input h-8 w-auto py-0 text-xs" value={r.status} onChange={(e) => setStatus(r, e.target.value as ReadinessStatus)} aria-label="الحالة">
                          {(Object.keys(READINESS) as ReadinessStatus[]).map((k) => <option key={k} value={k}>{READINESS[k].label}</option>)}
                        </select>
                      ) : <Pill map={READINESS} value={r.status} />}
                      {canUpdate(r) && <button className="btn-ghost btn-sm" onClick={() => setEdit(r)}>تفاصيل</button>}
                      {manage && <Confirm label="حذف" message={`حذف البند «${r.item_title}»؟`} onConfirm={() => del(r)} />}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? "بند جاهزية" : "بند جاهزية جديد"} footer={<><button className="btn-primary flex-1" onClick={save}>حفظ</button><button className="btn-ghost" onClick={() => setEdit(null)}>إلغاء</button></>}>
        {edit && (
          <div className="grid gap-3">
            <Field label="الفئة"><Pick value={edit.category_id} onChange={(v) => setEdit({ ...edit, category_id: v ?? undefined })} options={cats.data.filter((c) => c.is_active).map((c) => ({ id: c.id, label: c.name_ar }))} className="input disabled:opacity-60" /></Field>
            <Field label="البند"><input className="input" disabled={!manage} value={edit.item_title ?? ""} onChange={(e) => setEdit({ ...edit, item_title: e.target.value })} /></Field>
            <Field label="المتطلب"><textarea className="input" disabled={!manage} value={edit.requirement_description ?? ""} onChange={(e) => setEdit({ ...edit, requirement_description: e.target.value })} /></Field>
            {manage && <>
              <div className="grid grid-cols-2 gap-3">
                <Field label="القسم"><Pick value={edit.responsible_department_id} onChange={(v) => setEdit({ ...edit, responsible_department_id: v, responsible_role_id: null })} options={ops.departments.map((d) => ({ id: d.id, label: d.name_ar }))} /></Field>
                <Field label="المسمى"><Pick value={edit.responsible_role_id} onChange={(v) => setEdit({ ...edit, responsible_role_id: v })} options={ops.titles.filter((t) => !edit.responsible_department_id || t.department_id === edit.responsible_department_id).map((t) => ({ id: t.id, label: t.name_ar }))} /></Field>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Field label="الشخص المسؤول"><Pick value={edit.responsible_user_id} onChange={(v) => setEdit({ ...edit, responsible_user_id: v })} options={ops.people.filter((p) => p.active && p.ops_role_id).map((p) => ({ id: p.id, label: p.full_name }))} empty="— غير معيّن —" /></Field>
                <Field label="الاستحقاق"><input type="date" className="input" value={edit.due_date ?? ""} onChange={(e) => setEdit({ ...edit, due_date: e.target.value })} /></Field>
              </div>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!edit.is_critical} disabled={!!edit.id && !!edit.is_critical && !ops.can("readiness.decide")} onChange={(e) => setEdit({ ...edit, is_critical: e.target.checked })} /> حرج للسلامة (يمنع قرار GO حتى يكتمل)</label>
            </>}
            <Field label="الحالة"><select className="input" value={edit.status ?? "not_ready"} onChange={(e) => setEdit({ ...edit, status: e.target.value as ReadinessStatus })}>{(Object.keys(READINESS) as ReadinessStatus[]).map((k) => <option key={k} value={k}>{READINESS[k].label}</option>)}</select></Field>
            <Field label="الدليل (مرجع، رابط، مكان المستند)"><input className="input" value={edit.evidence_note ?? ""} onChange={(e) => setEdit({ ...edit, evidence_note: e.target.value })} /></Field>
            <Field label="ملاحظات"><textarea className="input" value={edit.comments ?? ""} onChange={(e) => setEdit({ ...edit, comments: e.target.value })} /></Field>
          </div>
        )}
      </Modal>
    </div>
  );
}
