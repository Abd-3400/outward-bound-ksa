"use client";
import { Attachments } from "@/components/ops/Attachments";
import { useState } from "react";
import { sb } from "@/lib/supabase";
import { useQueryParam } from "@/lib/hooks";
import { useLoad, useOps } from "@/lib/ops/data";
import { useAuth } from "@/lib/auth";
import { DELIV_STATUS, DEV_AREA, INIT_STATUS, PRIO, type Tone } from "@/lib/ops/labels";
import { Modal, PageHeader, useToast } from "@/components/ui";
import { Spinner } from "@/components/brand";
import { Crumbs, Empty, Kpi, Pill, Progress, Tabs, fmtD } from "@/components/ops/ui";
import { FormFields, Registry, pill, toPayload, txt, useRefMaps, type Row } from "@/components/ops/Registry";
import { TaskTable } from "@/components/ops/TaskTable";
import { FinancePanel } from "@/components/ops/finance";
import { Act, DELIV_FIELDS, DecisionsPanel, INIT_FIELDS, IssuesPanel, SOP_COLS, SOP_FIELDS } from "@/components/ops/internal";

type T = "overview" | "tasks" | "deliverables" | "finance" | "issues" | "decisions" | "sops" | "files";
const M = (m: Record<string, { label: string; tone: Tone }>) => m;

/** One development initiative: overview, linked tasks, deliverables, budget, issues, decisions and SOPs. */
export default function InitiativePage() {
  const id = useQueryParam("id");
  const ops = useOps();
  const toast = useToast();
  const me = useAuth().profile?.id;
  const [t, setT] = useState<T>("overview");
  const [edit, setEdit] = useState<Row | null>(null);
  const maps = useRefMaps(INIT_FIELDS);
  const d = useLoad<Row | null>(() => sb().from("initiatives_v").select("*").eq("id", id!).maybeSingle(), [id]);
  if (d.loading && !d.data) return <Spinner />;
  const x = d.data;
  if (!x) return <Empty title="المبادرة غير موجودة أو ليست لديك صلاحية الاطلاع عليها" />;
  const manage = ops.can("development.manage");
  const owner = x.owner_user_id === me;
  const save = async () => {
    if (!edit) return;
    const v = toPayload(INIT_FIELDS, edit);
    if (typeof v === "string") return toast(v, "warn");
    const { data, error } = await sb().from("development_initiatives").update(v).eq("id", x.id!).select("id");
    if (error) return toast(error.message, "err");
    if (!data?.length) return toast("ليست لديك صلاحية", "err");
    toast("تم الحفظ ✓"); setEdit(null); void d.reload();
  };
  const I = ({ k, v }: { k: string; v: unknown }) => <div><div className="text-xs text-muted">{k}</div><div className="whitespace-pre-wrap">{v ? String(v) : "—"}</div></div>;
  return (
    <div className="space-y-4">
      <Crumbs items={[{ label: "مركز التطوير", href: "/ops/development" }, { label: String(x.initiative_code) }]} />
      <PageHeader title={String(x.title)} subtitle={`${x.initiative_code} · ${DEV_AREA[String(x.development_area)]?.label ?? ""}`}
        actions={(manage || owner) ? <button className="btn-ghost btn-sm" onClick={() => setEdit({ ...x })}>تعديل</button> : undefined} />
      <div className="flex flex-wrap items-center gap-2"><Pill map={M(INIT_STATUS)} value={String(x.status)} /><Pill map={M(PRIO)} value={String(x.priority)} />
        {x.is_overdue ? <span className="text-xs font-bold text-danger">متأخرة عن التاريخ المستهدف</span> : null}</div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Kpi label="التقدم" value={`${Number(x.progress ?? 0)}%`} />
        <Kpi label="مهام مفتوحة" value={String(x.open_tasks ?? 0)} hint={`من ${x.task_count ?? 0}`} />
        <Kpi label="مهام متأخرة" value={String(x.overdue_tasks ?? 0)} tone={Number(x.overdue_tasks) > 0 ? "danger" : "forest"} />
        <Kpi label="مخرجات معتمدة" value={`${x.deliverables_approved ?? 0} / ${x.deliverables ?? 0}`} />
        <Kpi label="عوائق مفتوحة" value={String(x.open_issues ?? 0)} tone={Number(x.open_issues) > 0 ? "warn" : "forest"} />
      </div>
      <Progress value={Number(x.progress ?? 0)} />
      <Tabs value={t} onChange={setT} tabs={[
        { key: "overview", label: "نظرة عامة" }, { key: "tasks", label: "المهام" }, { key: "deliverables", label: "المخرجات" },
        ...(ops.can("finance.view") || ops.hasAccess ? [{ key: "finance" as T, label: "الميزانية" }] : []),
        { key: "issues", label: "العوائق" }, { key: "decisions", label: "القرارات" }, { key: "sops", label: "الإجراءات (SOP)" }, { key: "files", label: "المرفقات" },
      ]} />
      {t === "overview" && (
        <div className="card grid gap-4 p-4 text-sm sm:grid-cols-2">
          <I k="المشكلة أو الفرصة" v={x.problem_statement} /><I k="الهدف" v={x.objective} />
          <I k="المخرج المتوقع" v={x.expected_deliverable} /><I k="مؤشرات النجاح" v={x.success_metrics} />
          <I k="الراعي" v={ops.title(x.sponsor_role_id as string)} /><I k="المسؤول" v={x.owner_user_id ? ops.person(x.owner_user_id as string) : ops.title(x.owner_role_id as string)} />
          <I k="القسم" v={ops.dept(x.department_id as string)} /><I k="الفترة" v={`${fmtD(x.start_date as string)} ← ${fmtD(x.target_date as string)}`} />
          {x.status === "blocked" && <I k="سبب التوقف" v={x.blocker_description} />}
          <I k="النتيجة المتحققة" v={x.outcome} /><I k="ملاحظات" v={x.notes} />
        </div>
      )}
      {t === "tasks" && <TaskTable scope={{ development_initiative_id: x.id! }} showContext={false} allowCreate={manage || ops.can("tasks.create")} />}
      {t === "deliverables" && <Registry table="development_deliverables" scope={{ initiative_id: x.id! }} fields={DELIV_FIELDS}
        columns={[
          { label: "المخرج", render: (r) => <><div className="font-semibold">{String(r.title)}</div><div className="text-xs text-muted">{String(r.acceptance_criteria ?? "")}</div></> },
          { label: "الاستحقاق", render: (r) => txt(fmtD(r.due_date as string)) },
          { label: "الدليل", render: (r) => txt(r.evidence_note) },
          { label: "الحالة", render: (r, c) => <>{pill(DELIV_STATUS, r.status)}{r.approved_by ? <div className="text-xs text-muted">{c.person(r.approved_by)}</div> : null}</> },
        ]}
        order={[{ col: "due_date", nullsFirst: false }]} defaults={{ status: "pending" }} canCreate={manage}
        canEdit={(r: Row) => (manage || owner) && !["approved"].includes(String(r.status))} canDelete={(r: Row) => manage && r.status === "pending"}
        prepare={(p, e) => (["approved", "rejected"].includes(String(p.status)) && e.status !== p.status ? "الاعتماد أو الرفض من أزرار الصف" : p)}
        actions={(r, c) => r.status === "submitted" && manage && r.submitted_by !== me ? <>
          <Act table="development_deliverables" id={String(r.id)} label="اعتماد" className="btn-primary btn-sm" patch={{ status: "approved" }} onDone={() => { c.reload(); void d.reload(); }} message="اعتماد هذا المخرج؟" />
          <Act table="development_deliverables" id={String(r.id)} label="رفض" className="btn-ghost btn-sm text-danger" patch={{ status: "rejected" }} onDone={c.reload} ask={[{ key: "evidence_note", label: "ملاحظات الرفض", required: true }]} />
        </> : null}
        addLabel="مخرج" empty="لا توجد مخرجات" />}
      {t === "finance" && <FinancePanel initiativeId={x.id!} />}
      {t === "issues" && <IssuesPanel scope={{ development_initiative_id: x.id! }} />}
      {t === "decisions" && <DecisionsPanel rel={{ type: "initiative", id: x.id! }} />}
      {t === "sops" && <Registry table="sop_documents" view="sop_register_v" scope={{ initiative_id: x.id! }} fields={SOP_FIELDS.filter((f) => f.key !== "initiative_id")} columns={SOP_COLS}
        defaults={{ category: "operations", version: "1.0", status: "draft" }} canCreate={manage || ops.can("internal.manage")} canEdit={(r: Row) => ["draft", "under_review"].includes(String(r.status)) && (manage || r.created_by === me)}
        addLabel="إجراء" empty="لا توجد إجراءات مرتبطة" />}
      {t === "files" && <Attachments entity="initiative" id={x.id!} />}
      <Modal open={!!edit} onClose={() => setEdit(null)} title="تعديل المبادرة" footer={<><button className="btn-primary flex-1" onClick={save}>حفظ</button><button className="btn-ghost" onClick={() => setEdit(null)}>إلغاء</button></>}>
        {edit && <FormFields fields={manage ? INIT_FIELDS : INIT_FIELDS.filter((f) => ["status", "progress_percent", "blocker_description", "outcome", "notes"].includes(f.key))} value={edit} onChange={setEdit} maps={maps} editing />}
      </Modal>
    </div>
  );
}
