"use client";
import { useState } from "react";
import Link from "next/link";
import { sb } from "@/lib/supabase";
import { useQueryParam } from "@/lib/hooks";
import { useLoad, useOps } from "@/lib/ops/data";
import { useAuth } from "@/lib/auth";
import { APPROVAL, BUDGET_STATUS, COMMIT_STATUS, money } from "@/lib/ops/labels";
import { PageHeader } from "@/components/ui";
import { Spinner } from "@/components/brand";
import { Empty, Kpi, Pill, Tabs } from "@/components/ops/ui";
import { Registry, type Row } from "@/components/ops/Registry";
import { ApprovalButtons, prepMoney, COMMIT_COLS, EXPENSE_COLS, PR_COLS, commitmentFields, expenseFields, prFields } from "@/components/ops/finance";
import { courseRef } from "@/components/ops/defs4";
import type { Tone } from "@/lib/ops/labels";

type O = { scope: "project" | "course"; id: string; code: string; name: string; project_id: string; approved_budget: number | null; committed: number; actual: number; remaining: number | null;
  variance: number | null; pending_count: number; unpaid_amount: number; utilization: number | null; budget_status: string | null; closed: boolean };
type T = "overview" | "approvals" | "expenses" | "commitments" | "purchases" | "categories";
const M = (m: Record<string, { label: string; tone: Tone }>) => m;

export default function FinancePage() {
  const ops = useOps();
  const me = useAuth().profile?.id;
  const view = ops.can("finance.view");
  const fm = ops.can("finance.manage");
  const [t, setT] = useState<T>((useQueryParam("tab") as T) || (view ? "overview" : "purchases"));
  const ov = useLoad<O[]>(() => view ? sb().rpc("finance_overview") : Promise.resolve({ data: [], error: null }), [view]);
  const cats = useLoad<{ category: string; name_ar: string; actual: number; expenses: number }[]>(() => view ? sb().rpc("spend_by_category", {}) : Promise.resolve({ data: [], error: null }), [view]);
  const pend = useLoad<Row[]>(() => view ? sb().from("budgets").select("id,budget_code,status,total_budget,course_id,project_id,submitted_by,created_by").eq("status", "submitted") : Promise.resolve({ data: [], error: null }), [view]);
  const rows = ov.data ?? [];
  const projects = rows.filter((r) => r.scope === "project");
  const sum = (k: keyof O) => projects.reduce((a, r) => a + Number(r[k] ?? 0), 0);
  const tabs = view ? [{ key: "overview", label: "الموقف المالي" }, { key: "approvals", label: "الاعتمادات" }, { key: "expenses", label: "المصروفات" }, { key: "commitments", label: "الالتزامات" }, { key: "purchases", label: "طلبات الشراء" }, { key: "categories", label: "فئات التكلفة" }]
                    : [{ key: "purchases", label: "طلباتي للشراء" }];
  const all = { projectId: null };
  return (
    <div className="space-y-4">
      <PageHeader title="العمليات المالية" subtitle="الميزانيات المعتمدة، الالتزامات، المصروف الفعلي، المتبقي والانحراف، الاعتمادات والإغلاق المالي (ضبط مالي تشغيلي — ليس نظامًا محاسبيًا)" />
      <Tabs value={t} onChange={setT} tabs={tabs as { key: T; label: string }[]} />
      {t === "overview" && (!ov.data ? <Spinner /> : (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <Kpi label="الميزانيات المعتمدة (المشاريع)" value={money(sum("approved_budget"))} />
            <Kpi label="الالتزامات القائمة" value={money(sum("committed"))} tone="desert" />
            <Kpi label="المصروف الفعلي" value={money(sum("actual"))} />
            <Kpi label="مستحقات غير مدفوعة" value={money(sum("unpaid_amount"))} tone="warn" />
            <Kpi label="مصروفات بانتظار الاعتماد" value={rows.reduce((a, r) => a + Number(r.scope === "project" ? r.pending_count : 0), 0)} tone="warn" href="/ops/finance?tab=approvals" />
          </div>
          {!rows.length ? <Empty title="لا توجد سجلات مالية بعد" hint="ابدأ بإعداد ميزانية من صفحة المشروع أو الكورس (تبويب المالية)." /> : (
            <div className="card overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-sand-light/60 text-xs text-muted"><tr>{["النطاق", "الميزانية", "المعتمد", "الالتزامات", "الفعلي", "المتبقي", "الانحراف", "الاستخدام", "بانتظار", "الإغلاق"].map((h) => <th key={h} className="p-2 text-start">{h}</th>)}</tr></thead>
                <tbody className="divide-y divide-sand">
                  {[...projects.flatMap((p) => [p, ...rows.filter((c) => c.scope === "course" && c.project_id === p.id)]), ...rows.filter((c) => c.scope === "course" && !projects.some((p) => p.id === c.project_id))].map((r) => (
                    <tr key={r.scope + r.id} className={r.scope === "project" ? "bg-sand-light/30 font-semibold" : ""}>
                      <td className="p-2"><Link className="text-navy hover:underline" href={r.scope === "project" ? `/ops/project?id=${r.id}` : `/ops/course?id=${r.id}`}>{r.scope === "course" ? "↳ " : ""}{r.code} {r.name}</Link></td>
                      <td className="p-2">{r.budget_status ? <Pill map={M(BUDGET_STATUS)} value={r.budget_status} /> : "—"}</td>
                      <td className="p-2">{money(r.approved_budget)}</td><td className="p-2">{money(r.committed)}</td><td className="p-2">{money(r.actual)}</td>
                      <td className={`p-2 ${r.remaining != null && r.remaining < 0 ? "text-danger" : ""}`}>{money(r.remaining)}</td>
                      <td className={`p-2 ${r.variance != null && r.variance > 0 ? "font-bold text-danger" : ""}`}>{money(r.variance)}</td>
                      <td className={`p-2 ${r.utilization != null && r.utilization > 100 ? "text-danger" : ""}`}>{r.utilization != null ? `${r.utilization}%` : "—"}</td>
                      <td className="p-2">{r.pending_count || "—"}</td><td className="p-2">{r.closed ? "مغلق" : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {!!cats.data?.length && (
            <div className="card p-4">
              <b className="text-sm">المصروف الفعلي حسب فئة التكلفة</b>
              <div className="mt-2 space-y-1">{cats.data.map((c) => { const max = Math.max(...cats.data!.map((x) => Number(x.actual))); return (
                <div key={c.category} className="flex items-center gap-2 text-sm"><span className="w-32 shrink-0">{c.name_ar}</span><div className="h-2 flex-1 rounded-full bg-sand-light"><div className="h-2 rounded-full bg-navy" style={{ width: `${(100 * Number(c.actual)) / max}%` }} /></div><span className="w-32 text-end tabular-nums">{money(c.actual)}</span></div>); })}</div>
            </div>
          )}
        </div>
      ))}
      {t === "approvals" && (
        <div className="space-y-4">
          <h3 className="font-bold text-navy">ميزانيات بانتظار الاعتماد</h3>
          {!pend.data?.length ? <Empty title="لا توجد ميزانيات بانتظار الاعتماد" /> : <div className="card divide-y divide-sand">{pend.data.map((b) => <div key={String(b.id)} className="flex items-center gap-3 p-3 text-sm"><Link className="font-semibold text-navy hover:underline" href={`/ops/budget?id=${b.id}`}>{String(b.budget_code)}</Link><span>{money(b.total_budget as number)}</span><span className="text-xs text-muted">قدّمها {ops.person(b.submitted_by as string)}</span><span className="ms-auto"><ApprovalButtons table="budgets" row={b} statusKey="status" onDone={() => void pend.reload()} /></span></div>)}</div>}
          <Registry title="مصروفات بانتظار الاعتماد" table="expenses" scope={{ approval_status: "submitted" }} fields={expenseFields(all)} columns={[{ label: "النطاق", render: (r, x) => <span className="text-xs">{x.ref("course_id", r.course_id)}</span> }, ...EXPENSE_COLS]}
            order={[{ col: "submitted_at" }]} actions={(r, x) => <ApprovalButtons table="expenses" row={r} onDone={() => x.reload()} />} empty="لا توجد مصروفات بانتظار الاعتماد" />
          <Registry title="طلبات شراء بانتظار الاعتماد" table="purchase_requests" scope={{ approval_status: "submitted" }} fields={prFields(all)} columns={PR_COLS}
            order={[{ col: "created_at" }]} actions={(r, x) => <ApprovalButtons table="purchase_requests" row={r} ownerKeys={["requested_by"]} onDone={() => x.reload()} />} empty="لا توجد طلبات شراء بانتظار الاعتماد" />
        </div>
      )}
      {t === "expenses" && <Registry table="expenses" fields={[{ key: "course_id", label: "الكورس", type: "ref", ref: courseRef, required: true, lockOnEdit: true }, ...expenseFields(all)]}
        columns={[{ label: "الكورس", render: (r, x) => <span className="text-xs">{x.ref("course_id", r.course_id)}</span> }, ...EXPENSE_COLS]} order={[{ col: "expense_date", asc: false }]}
        statusKey="approval_status" statusMap={APPROVAL} search={["description", "expense_code"]}
        defaults={{ expense_date: new Date().toISOString().slice(0, 10), currency: "SAR", approval_status: "draft", payment_status: "unpaid", category: "OTHER" }}
        prepare={prepMoney}
        canCreate={fm} canEdit={(r: Row) => fm && r.approval_status !== "submitted"} canDelete={(r: Row) => fm && r.approval_status === "draft"} addLabel="مصروف" empty="لا توجد مصروفات"
        actions={(r, x) => <ApprovalButtons table="expenses" row={r} onDone={() => x.reload()} />} />}
      {t === "commitments" && <Registry table="financial_commitments" view="commitments_v" fields={[{ key: "course_id", label: "الكورس", type: "ref", ref: courseRef, lockOnEdit: true }, ...commitmentFields(all)]}
        columns={[{ label: "الكورس", render: (r, x) => <span className="text-xs">{x.ref("course_id", r.course_id)}</span> }, ...COMMIT_COLS]} statusKey="status" statusMap={COMMIT_STATUS}
        defaults={{ currency: "SAR" }} prepare={prepMoney}
        canCreate={fm} canEdit={(r: Row) => fm && r.status === "open"} addLabel="التزام" empty="لا توجد التزامات" />}
      {t === "purchases" && <Registry table="purchase_requests" fields={[{ key: "course_id", label: "الكورس", type: "ref", ref: courseRef, lockOnEdit: true }, ...prFields(all)]}
        columns={PR_COLS} statusKey="approval_status" statusMap={APPROVAL} search={["description", "request_code"]}
        defaults={{ currency: "SAR", priority: "medium", status: "open" }} canCreate canEdit={(r: Row) => fm || (r.requested_by === me && ["draft", "rejected"].includes(String(r.approval_status)))}
        canDelete={(r: Row) => r.requested_by === me && r.approval_status === "draft"} addLabel="طلب شراء" empty="لا توجد طلبات شراء"
        actions={(r, x) => <ApprovalButtons table="purchase_requests" row={r} ownerKeys={["requested_by"]} onDone={() => x.reload()} />} />}
      {t === "categories" && <Registry table="cost_categories" fields={[{ key: "code", label: "الرمز", type: "text", required: true, lockOnEdit: true }, { key: "name_ar", label: "الاسم", type: "text", required: true }, { key: "name_en", label: "English", type: "text", required: true }, { key: "sort_order", label: "الترتيب", type: "number" }, { key: "is_active", label: "نشطة", type: "bool" }]}
        columns={[{ label: "الرمز", render: (r) => String(r.code) }, { label: "الاسم", render: (r) => String(r.name_ar) }, { label: "English", render: (r) => String(r.name_en) }, { label: "نشطة", render: (r) => (r.is_active ? "نعم" : "لا") }]}
        order={[{ col: "sort_order" }]} defaults={{ is_active: true, sort_order: 50 }} canCreate={fm} canEdit={fm} addLabel="فئة" pageSize={100} idKey="code" />}
    </div>
  );
}
