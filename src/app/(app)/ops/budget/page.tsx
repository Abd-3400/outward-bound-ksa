"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { sb } from "@/lib/supabase";
import { useQueryParam } from "@/lib/hooks";
import { useLoad, useOps } from "@/lib/ops/data";
import { useAuth } from "@/lib/auth";
import { BUDGET_STATUS, money } from "@/lib/ops/labels";
import { PageHeader, useToast } from "@/components/ui";
import { Spinner } from "@/components/brand";
import { Confirm, Crumbs, Empty, Pill, fmtDT } from "@/components/ops/ui";
import { Registry, txt, type Row } from "@/components/ops/Registry";
import { ApprovalButtons } from "@/components/ops/finance";
import { supplierRef } from "@/components/ops/defs4";
import type { Tone } from "@/lib/ops/labels";

type B = Row & { id: string; budget_code: string; title: string | null; budget_version: number; status: string; total_budget: number; approved_amount: number | null; currency: string;
  project_id: string | null; course_id: string | null; development_initiative_id: string | null; submitted_by: string | null; submitted_at: string | null; approved_by: string | null; approved_at: string | null;
  rejection_reason: string | null; created_by: string | null; notes: string | null; projects: { project_code: string; project_name: string } | null; courses: { course_code: string; name: string } | null };
const M = (m: Record<string, { label: string; tone: Tone }>) => m;

export default function BudgetPage() {
  const id = useQueryParam("id");
  const ops = useOps();
  const toast = useToast();
  const router = useRouter();
  const me = useAuth().profile?.id;
  const b = useLoad<B | null>(() => sb().from("budgets").select("*, projects(project_code,project_name), courses(course_code,name)").eq("id", id!).maybeSingle(), [id]);
  if (b.loading && !b.data) return <Spinner />;
  const x = b.data;
  if (!x) return <Empty title="الميزانية غير موجودة أو ليست لديك صلاحية عرض المالية" />;
  const editable = ["draft", "rejected"].includes(x.status) && ops.can("finance.manage");
  const back = x.course_id ? `/ops/course?id=${x.course_id}` : x.project_id ? `/ops/project?id=${x.project_id}` : `/ops/initiative?id=${x.development_initiative_id}`;
  const scopeName = x.courses ? `${x.courses.course_code} ${x.courses.name}` : x.projects ? `${x.projects.project_code} ${x.projects.project_name}` : "مبادرة تطوير";
  const set = async (v: Row) => {
    const { data, error } = await sb().from("budgets").update(v).eq("id", x.id).select("id");
    if (error) return toast(error.message, "err");
    if (!data?.length) return toast("ليست لديك صلاحية", "err");
    toast("تم ✓"); void b.reload();
  };
  return (
    <div className="space-y-4">
      <Crumbs items={[{ label: "المالية", href: "/ops/finance" }, { label: scopeName, href: back }, { label: x.budget_code }]} />
      <PageHeader title={`ميزانية ${x.budget_code}`} subtitle={`${scopeName} · الإصدار ${x.budget_version}`} />
      <div className="flex flex-wrap items-center gap-2">
        <Pill map={M(BUDGET_STATUS)} value={x.status} />
        <span className="text-sm">الإجمالي <b>{money(x.total_budget)}</b>{x.approved_amount != null ? <> · المعتمد <b>{money(x.approved_amount)}</b></> : null}</span>
        <span className="text-xs text-muted">{x.submitted_at ? `قُدمت ${fmtDT(x.submitted_at)} · ${ops.person(x.submitted_by)}` : ""}{x.approved_at ? ` · اعتُمدت ${fmtDT(x.approved_at)} · ${ops.person(x.approved_by)}` : ""}</span>
        <span className="ms-auto flex gap-1">
          {editable && <Confirm label="تقديم للاعتماد" message="تقديم الميزانية للاعتماد؟ تُقفل البنود بعد التقديم." className="btn-primary btn-sm" onConfirm={() => set({ status: "submitted" })} />}
          {x.status === "submitted" && ops.can("finance.manage") && x.submitted_by === me && <Confirm label="سحب" message="سحب الميزانية وإعادتها مسودة؟" onConfirm={() => set({ status: "draft" })} />}
          <ApprovalButtons table="budgets" row={x} statusKey="status" onDone={() => void b.reload()} />
          {["approved", "rejected", "superseded"].includes(x.status) && ops.can("finance.manage") && <Confirm label="إصدار جديد" message="إنشاء إصدار جديد بنسخ البنود؟ يحل محل المعتمد بعد اعتماده." onConfirm={async () => {
            const { data, error } = await sb().rpc("new_budget_version", { p_budget: x.id });
            if (error) return toast(error.message, "err");
            router.push(`/ops/budget?id=${data}`);
          }} />}
          {x.status === "draft" && ops.can("finance.manage") && <Confirm label="حذف" message="حذف مسودة الميزانية؟" onConfirm={async () => { const { error } = await sb().from("budgets").delete().eq("id", x.id); if (error) return toast(error.message, "err"); router.push(back); }} />}
        </span>
      </div>
      {x.status === "rejected" && x.rejection_reason && <div className="card border-danger/30 bg-danger/5 p-3 text-sm text-danger">سبب الرفض: {x.rejection_reason}</div>}
      {x.created_by === me && x.status === "submitted" && <p className="text-xs text-muted">الاعتماد يتم بواسطة مستخدم مالي آخر (فصل المهام).</p>}
      <Registry title="بنود الميزانية" table="budget_lines" view="budget_lines_v" scope={{ budget_id: x.id }} deps={[x.status]} pageSize={100}
        fields={[{ key: "cost_category", label: "فئة التكلفة", type: "ref", required: true, ref: { table: "cost_categories", label: "name_ar", select: "id:code,name_ar", order: "sort_order" } },
          { key: "description", label: "الوصف", type: "text", required: true, full: true }, { key: "planned_amount", label: "المبلغ المخطط", type: "money", min: 0, required: true },
          { key: "supplier_id", label: "المورد", type: "ref", ref: supplierRef }]}
        columns={[
          { label: "البند", render: (r, c) => <><div className="font-semibold">{String(r.description)}</div><div className="text-xs text-muted">{c.ref("cost_category", r.cost_category)}{r.supplier_id ? ` · ${c.ref("supplier_id", r.supplier_id)}` : ""}</div></> },
          { label: "المخطط", render: (r) => money(r.planned_amount as number) },
          { label: "الالتزامات", render: (r) => money(r.committed_amount as number) },
          { label: "الفعلي", render: (r) => money(r.actual_amount as number) },
          { label: "المتبقي", render: (r) => <span className={Number(r.remaining_amount) < 0 ? "font-bold text-danger" : ""}>{money(r.remaining_amount as number)}</span> },
          { label: "الانحراف", render: (r) => <span className={Number(r.variance_amount) > 0 ? "font-bold text-danger" : "text-forest"}>{money(r.variance_amount as number)}</span> },
        ]}
        order={[{ col: "sort_order" }, { col: "created_at" }]} canCreate={editable} canEdit={editable} canDelete={editable} addLabel="بند" empty="لا توجد بنود" emptyHint="أضف بنود الميزانية حسب فئات التكلفة." onSaved={() => void b.reload()} />
      {x.notes && <div className="card p-3 text-sm">{txt(x.notes)}</div>}
      <Link className="text-sm text-navy underline" href={back}>← العودة</Link>
    </div>
  );
}
