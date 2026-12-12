"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { sb } from "@/lib/supabase";
import { useLoad, useOps } from "@/lib/ops/data";
import { useAuth } from "@/lib/auth";
import { APPROVAL, BUDGET_STATUS, COMMIT_STATUS, CURRENCY, PAYMENT, PR_STATUS, PRIORITY, money } from "@/lib/ops/labels";
import { Field, Modal, useToast } from "@/components/ui";
import { Spinner } from "@/components/brand";
import { Confirm, Empty, Kpi, Pill, Tabs, fmtD } from "./ui";
import { Registry, pill, txt, type ColDef, type FieldDef, type Row } from "./Registry";
import { supplierRef } from "./defs4";
import type { Tone } from "@/lib/ops/labels";

const M = (m: Record<string, { label: string; tone: Tone }>) => m;
export type Pos = { approved_budget: number | null; draft_budget: number | null; committed: number; actual: number; remaining: number | null; variance: number | null;
  pending_count: number; pending_amount: number; unpaid_amount: number; utilization: number | null; budget_status: string | null };
export interface Scope { projectId?: string | null; courseId?: string | null; initiativeId?: string | null }

const catRef = { table: "cost_categories", label: "name_ar", select: "id:code,name_ar", order: "sort_order", eq: { is_active: "true" } };
const lineRef = (s: Scope) => ({ table: "budget_lines_v", label: "line_label", select: "id,line_label", order: "line_label",
  eq: { budget_status: "approved", ...(s.courseId ? { budget_course_id: s.courseId } : s.projectId ? { budget_project_id: s.projectId } : s.initiativeId ? { budget_initiative_id: s.initiativeId } : {}) } });
const scopeEq = (s: Scope): Record<string, string> => (s.courseId ? { course_id: s.courseId } : s.projectId ? { project_id: s.projectId } : s.initiativeId ? { development_initiative_id: s.initiativeId } : {});

/** Approve / reject buttons for any row with approval_status (reason required for rejection). */
export function ApprovalButtons({ table, row, onDone, statusKey = "approval_status", ownerKeys = ["submitted_by", "created_by"] }: { table: string; row: Row; onDone: () => void; statusKey?: string; ownerKeys?: string[] }) {
  const ops = useOps();
  const toast = useToast();
  const me = useAuth().profile?.id;
  const [rej, setRej] = useState(false);
  const [reason, setReason] = useState("");
  if (row[statusKey] !== "submitted" || !ops.can("finance.approve") || ownerKeys.some((k) => row[k] === me)) return null;
  const run = async (v: Row) => {
    const { data, error } = await sb().from(table).update(v).eq("id", row.id!).select("id");
    if (error) return toast(error.message, "err");
    if (!data?.length) return toast("ليست لديك صلاحية", "err");
    toast("تم ✓"); setRej(false); onDone();
  };
  return (
    <>
      <Confirm label="اعتماد" message="اعتماد هذا السجل؟ لا يمكن تعديله بعد الاعتماد." onConfirm={() => run({ [statusKey]: "approved" })} className="btn-primary btn-sm" />
      <button className="btn-ghost btn-sm text-danger" onClick={() => { setRej(true); setReason(""); }}>رفض</button>
      <Modal open={rej} onClose={() => setRej(false)} title="رفض" footer={<><button className="btn-primary flex-1" onClick={() => run({ [statusKey]: "rejected", rejection_reason: reason })}>رفض</button><button className="btn-ghost" onClick={() => setRej(false)}>إلغاء</button></>}>
        <Field label="سبب الرفض"><textarea className="input" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
      </Modal>
    </>
  );
}

function Submit({ table, row, onDone, statusKey = "approval_status" }: { table: string; row: Row; onDone: () => void; statusKey?: string }) {
  const toast = useToast();
  if (!["draft", "rejected"].includes(String(row[statusKey]))) return null;
  return <Confirm label="تقديم للاعتماد" message="تقديم للاعتماد؟" className="btn-ghost btn-sm" onConfirm={async () => {
    const { data, error } = await sb().from(table).update({ [statusKey]: "submitted" }).eq("id", row.id!).select("id");
    if (error) return toast(error.message, "err");
    if (!data?.length) return toast("ليست لديك صلاحية", "err");
    toast("قُدّم للاعتماد ✓"); onDone();
  }} />;
}

// ------------------------------------------------------------------ field definitions
/** Normalise money inputs: SAR has rate 1, empty tax is 0. */
export const prepMoney = (p: Row): Row => ({ ...p, exchange_rate: p.currency === "SAR" || p.currency == null ? 1 : p.exchange_rate ?? 1, ...("tax_amount" in p ? { tax_amount: p.tax_amount ?? 0 } : {}) });
export const expenseFields = (s: Scope): FieldDef[] => [
  { key: "expense_date", label: "التاريخ", type: "date", required: true },
  { key: "category", label: "فئة التكلفة", type: "ref", ref: catRef, required: true },
  { key: "description", label: "الوصف", type: "textarea", required: true },
  { key: "amount", label: "المبلغ (قبل الضريبة)", type: "money", min: 0.01, required: true }, { key: "tax_amount", label: "الضريبة", type: "money", min: 0 },
  { key: "currency", label: "العملة", type: "select", options: CURRENCY, required: true },
  { key: "exchange_rate", label: "سعر الصرف إلى الريال", type: "number", min: 0.000001, hide: (r) => (r.currency ?? "SAR") === "SAR", hint: "المبالغ تُجمع بالريال" },
  { key: "supplier_id", label: "المورد", type: "ref", ref: supplierRef },
  { key: "budget_line_id", label: "بند الميزانية", type: "ref", ref: lineRef(s) },
  { key: "commitment_id", label: "الالتزام", type: "ref", ref: { table: "financial_commitments", label: "commitment_code,description", eq: { ...scopeEq(s) } as Record<string, string> } },
  { key: "payment_status", label: "حالة الدفع", type: "select", options: PAYMENT, required: true, hide: (r) => r.approval_status !== "approved" },
  { key: "payment_reference", label: "مرجع الدفع", type: "text", hide: (r) => r.approval_status !== "approved" },
];
export const EXPENSE_COLS: ColDef[] = [
  { label: "المصروف", render: (r) => <><div className="font-semibold">{String(r.description)}</div><div className="text-xs text-muted">{String(r.expense_code ?? "")} · {fmtD(r.expense_date as string)}</div></> },
  { label: "الفئة", render: (r, x) => <span className="text-xs">{x.ref("category", r.category)}</span> },
  { label: "المبلغ", render: (r) => <span className="whitespace-nowrap">{money(r.amount_sar as number)}{r.currency !== "SAR" ? <div className="text-[11px] text-muted">{String(r.amount)} {String(r.currency)}</div> : null}</span> },
  { label: "المورد", render: (r, x) => <span className="text-xs">{x.ref("supplier_id", r.supplier_id)}</span> },
  { label: "قدّمه", render: (r, x) => <span className="text-xs">{x.person(r.submitted_by ?? r.created_by)}</span> },
  { label: "الاعتماد", render: (r, x) => <>{pill(APPROVAL, r.approval_status)}{r.approved_by ? <div className="text-[11px] text-muted">{x.person(r.approved_by)}</div> : null}{r.rejection_reason && r.approval_status === "rejected" ? <div className="text-[11px] text-danger">{String(r.rejection_reason)}</div> : null}</> },
  { label: "الدفع", render: (r) => pill(PAYMENT, r.payment_status) },
];
export const commitmentFields = (s: Scope): FieldDef[] => [
  { key: "supplier_id", label: "المورد", type: "ref", ref: supplierRef, required: true },
  { key: "description", label: "الوصف", type: "textarea", required: true },
  { key: "committed_amount", label: "المبلغ", type: "money", min: 0.01, required: true },
  { key: "currency", label: "العملة", type: "select", options: CURRENCY, required: true },
  { key: "exchange_rate", label: "سعر الصرف إلى الريال", type: "number", min: 0.000001, hide: (r) => (r.currency ?? "SAR") === "SAR" },
  { key: "due_date", label: "تاريخ الاستحقاق", type: "date" },
  { key: "budget_line_id", label: "بند الميزانية", type: "ref", ref: lineRef(s) },
  { key: "purchase_request_id", label: "طلب الشراء المعتمد", type: "ref", ref: { table: "purchase_requests", label: "request_code,description", eq: { approval_status: "approved", ...scopeEq(s) } as Record<string, string> } },
];
export const COMMIT_COLS: ColDef[] = [
  { label: "الالتزام", render: (r) => <><div className="font-semibold">{String(r.description)}</div><div className="text-xs text-muted">{String(r.commitment_code ?? "")} · استحقاق {fmtD(r.due_date as string)}</div></> },
  { label: "المورد", render: (r, x) => <span className="text-xs">{x.ref("supplier_id", r.supplier_id)}</span> },
  { label: "المبلغ", render: (r) => money(r.amount_sar as number) },
  { label: "المفوتر", render: (r) => money(r.invoiced_sar as number) },
  { label: "القائم", render: (r) => <b>{money(r.outstanding_sar as number)}</b> },
  { label: "الحالة", render: (r) => pill(COMMIT_STATUS, r.status) },
];
export const prFields = (s: Scope): FieldDef[] => [
  { key: "description", label: "المطلوب", type: "textarea", required: true }, { key: "justification", label: "المبرر", type: "textarea" },
  { key: "estimated_amount", label: "المبلغ التقديري", type: "money", min: 0.01, required: true }, { key: "currency", label: "العملة", type: "select", options: CURRENCY, required: true },
  { key: "priority", label: "الأولوية", type: "select", options: PRIORITY, required: true }, { key: "required_date", label: "مطلوب بتاريخ", type: "date" },
  { key: "supplier_id", label: "المورد المقترح", type: "ref", ref: supplierRef }, { key: "department_id", label: "القسم الطالب", type: "dept" },
  { key: "budget_line_id", label: "بند الميزانية", type: "ref", ref: lineRef(s) },
  { key: "status", label: "حالة التنفيذ", type: "select", options: PR_STATUS, required: true, hide: (r) => r.approval_status !== "approved" },
];
export const PR_COLS: ColDef[] = [
  { label: "الطلب", render: (r) => <><div className="font-semibold">{String(r.description)}</div><div className="text-xs text-muted">{String(r.request_code ?? "")} · مطلوب {fmtD(r.required_date as string)}</div></> },
  { label: "الطالب", render: (r, x) => <span className="text-xs">{x.person(r.requested_by)} · {x.dept(r.department_id)}</span> },
  { label: "المبلغ", render: (r) => <span className="whitespace-nowrap">{money(r.estimated_amount as number, String(r.currency))}</span> },
  { label: "الأولوية", render: (r) => pill(PRIORITY, r.priority) },
  { label: "الاعتماد", render: (r, x) => <>{pill(APPROVAL, r.approval_status)}{r.approved_by ? <div className="text-[11px] text-muted">{x.person(r.approved_by)}</div> : null}{r.rejection_reason && r.approval_status === "rejected" ? <div className="text-[11px] text-danger">{String(r.rejection_reason)}</div> : null}</> },
  { label: "التنفيذ", render: (r) => pill(PR_STATUS, r.status) },
];

// ------------------------------------------------------------------ position card
export function PositionCard({ pos, closed }: { pos: Pos | null | undefined; closed?: boolean }) {
  if (!pos) return null;
  const over = pos.variance != null && pos.variance > 0;
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Kpi label="الميزانية المعتمدة" value={money(pos.approved_budget)} hint={pos.approved_budget == null ? (pos.draft_budget != null ? `مسودة ${money(pos.draft_budget)}` : "لا توجد ميزانية معتمدة") : undefined} />
        <Kpi label="الالتزامات القائمة" value={money(pos.committed)} tone="desert" />
        <Kpi label="المصروف الفعلي" value={money(pos.actual)} tone="navy" />
        <Kpi label="المتبقي" value={money(pos.remaining)} tone={pos.remaining != null && pos.remaining < 0 ? "danger" : "forest"} />
        <Kpi label="الانحراف" value={money(pos.variance)} tone={over ? "danger" : "forest"} hint={pos.utilization != null ? `الاستخدام ${pos.utilization}%` : undefined} />
        <Kpi label="بانتظار الاعتماد" value={pos.pending_count} tone={pos.pending_count ? "warn" : "muted"} hint={pos.pending_count ? money(pos.pending_amount) : undefined} />
      </div>
      <p className="text-[11px] text-muted">المتبقي = المعتمد − الالتزامات القائمة − الفعلي. الالتزام القائم = مبلغ الالتزام ناقص ما فُوتر منه (لا عدّ مزدوج). الانحراف = الفعلي − المعتمد (الموجب تجاوز). المبالغ بالريال شاملة الضريبة.{closed ? " · مغلق ماليًا" : ""}{pos.unpaid_amount ? ` · مستحقات غير مدفوعة ${money(pos.unpaid_amount)}` : ""}</p>
    </div>
  );
}

// ------------------------------------------------------------------ panel for a course / project / initiative
type T = "budgets" | "expenses" | "commitments" | "purchases" | "closure";
export function FinancePanel(s: Scope) {
  const ops = useOps();
  const toast = useToast();
  const router = useRouter();
  const me = useAuth().profile?.id;
  const [t, setT] = useState<T>("budgets");
  const [n, setN] = useState(0);
  const canView = ops.can("finance.view");
  const fm = ops.can("finance.manage");
  const pos = useLoad<Pos[]>(() => sb().rpc("finance_position", { p_project: s.courseId ? null : s.projectId ?? null, p_course: s.courseId ?? null, p_initiative: s.initiativeId ?? null }), [s.projectId, s.courseId, s.initiativeId, n]);
  const budgets = useLoad<Row[]>(() => {
    let q = sb().from("budgets").select("*").order("budget_version", { ascending: false });
    if (s.courseId) q = q.eq("course_id", s.courseId);
    else if (s.projectId) q = q.eq("project_id", s.projectId).is("course_id", null).is("program_id", null);
    else q = q.eq("development_initiative_id", s.initiativeId!);
    return q;
  }, [s.projectId, s.courseId, s.initiativeId, n]);
  const closure = useLoad<Row | null>(() => s.initiativeId ? Promise.resolve({ data: null, error: null }) : sb().from("financial_closures").select("*").eq(s.courseId ? "course_id" : "project_id", (s.courseId ?? s.projectId)!).maybeSingle(), [s.courseId, s.projectId, n]);
  const [notes, setNotes] = useState("");
  const refresh = () => setN(n + 1);
  const newBudget = async () => {
    const v: Row = s.courseId ? { course_id: s.courseId } : s.projectId ? { project_id: s.projectId } : { development_initiative_id: s.initiativeId };
    const { data, error } = await sb().from("budgets").insert(v).select("id").single();
    if (error) return toast(error.message, "err");
    router.push(`/ops/budget?id=${data.id}`);
  };
  const scope = scopeEq(s);
  const claimOnly = !canView; // course staff may only submit claims
  return (
    <div className="space-y-4">
      {canView ? <PositionCard pos={pos.data?.[0]} closed={!!closure.data} /> : <div className="card p-3 text-sm text-muted">الأرقام المالية متاحة لأصحاب صلاحية عرض المالية. يمكنك تقديم مطالبة مصروف لهذا الكورس.</div>}
      <Tabs value={claimOnly ? "expenses" : t} onChange={setT} tabs={(claimOnly ? [{ key: "expenses", label: "المصروفات / المطالبات" }] : [{ key: "budgets", label: "الميزانية" }, { key: "expenses", label: "المصروفات" }, { key: "commitments", label: "الالتزامات" }, { key: "purchases", label: "طلبات الشراء" }, ...(s.initiativeId ? [] : [{ key: "closure", label: "الإغلاق المالي" }])]) as { key: T; label: string }[]} />
      {!claimOnly && t === "budgets" && (
        <div className="space-y-2">
          <div className="flex items-center"><h3 className="font-bold text-navy">الميزانيات</h3>{fm && !budgets.data?.some((b) => ["draft", "submitted", "rejected"].includes(String(b.status))) && !budgets.data?.length && <button className="btn-primary btn-sm ms-auto" onClick={newBudget}><Plus className="h-4 w-4" /> إعداد ميزانية</button>}</div>
          {!budgets.data ? <Spinner /> : !budgets.data.length ? <Empty title="لا توجد ميزانية" hint={fm ? "أعد ميزانية بالبنود ثم قدّمها للاعتماد." : undefined} /> : (
            <div className="card divide-y divide-sand">
              {budgets.data.map((b) => (
                <Link key={String(b.id)} href={`/ops/budget?id=${b.id}`} className="flex flex-wrap items-center gap-3 p-3 text-sm hover:bg-sand-light/40">
                  <b>{String(b.budget_code)}</b><span className="text-xs text-muted">الإصدار {String(b.budget_version)}</span><Pill map={M(BUDGET_STATUS)} value={String(b.status)} />
                  <span className="ms-auto">الإجمالي {money(b.total_budget as number)}{b.approved_amount != null ? ` · المعتمد ${money(b.approved_amount as number)}` : ""}</span>
                </Link>
              ))}
            </div>
          )}
        </div>
      )}
      {(claimOnly || t === "expenses") && <Registry table="expenses" scope={scope} fields={expenseFields(s)} columns={EXPENSE_COLS} deps={[n]}
        order={[{ col: "expense_date", asc: false }]} statusKey="approval_status" statusMap={APPROVAL} search={["description", "expense_code"]}
        defaults={{ expense_date: new Date().toISOString().slice(0, 10), currency: "SAR", exchange_rate: 1, approval_status: "draft", payment_status: "unpaid", category: "OTHER" }}
        canCreate={fm || (!!s.courseId && !closure.data)} canEdit={(r: Row) => (r.approval_status === "approved" ? fm : ["draft", "rejected"].includes(String(r.approval_status)) && (fm || r.created_by === me))}
        canDelete={(r: Row) => r.approval_status === "draft" && (fm || r.created_by === me)} addLabel={fm ? "مصروف" : "مطالبة مصروف"} empty="لا توجد مصروفات"
        prepare={prepMoney}
        actions={(r, x) => <><Submit table="expenses" row={r} onDone={() => { x.reload(); refresh(); }} /><ApprovalButtons table="expenses" row={r} onDone={() => { x.reload(); refresh(); }} /></>} onSaved={refresh} />}
      {!claimOnly && t === "commitments" && <Registry table="financial_commitments" view="commitments_v" scope={scope} fields={commitmentFields(s)} columns={COMMIT_COLS} deps={[n]}
        order={[{ col: "created_at", asc: false }]} statusKey="status" statusMap={COMMIT_STATUS} defaults={{ currency: "SAR", exchange_rate: 1 }}
        prepare={prepMoney}
        canCreate={fm && !closure.data} canEdit={(r: Row) => fm && r.status === "open"} addLabel="التزام" empty="لا توجد التزامات" emptyHint="الالتزام = عقد أو أمر شراء مع مورد لم يُفوتر بالكامل بعد."
        actions={(r, x) => fm && r.status === "open" ? <Confirm label="إلغاء" message="إلغاء الالتزام؟" onConfirm={async () => { const { error } = await sb().from("financial_commitments").update({ status: "cancelled" }).eq("id", r.id!); if (error) toast(error.message, "err"); x.reload(); refresh(); }} /> : null} onSaved={refresh} />}
      {!claimOnly && t === "purchases" && <Registry table="purchase_requests" scope={scope} fields={prFields(s)} columns={PR_COLS} deps={[n]}
        order={[{ col: "created_at", asc: false }]} statusKey="approval_status" statusMap={APPROVAL} defaults={{ currency: "SAR", priority: "medium", approval_status: "draft", status: "open" }}
        canCreate canEdit={(r: Row) => fm || (r.requested_by === me && ["draft", "rejected"].includes(String(r.approval_status)))} canDelete={(r: Row) => r.requested_by === me && r.approval_status === "draft"}
        addLabel="طلب شراء" empty="لا توجد طلبات شراء"
        actions={(r, x) => <><Submit table="purchase_requests" row={r} onDone={() => x.reload()} /><ApprovalButtons table="purchase_requests" row={r} ownerKeys={["requested_by"]} onDone={() => x.reload()} /></>} />}
      {!claimOnly && t === "closure" && (
        <div className="card space-y-3 p-4 text-sm">
          {closure.data ? (
            <>
              <b className="text-forest">مغلق ماليًا</b> <span className="text-xs text-muted">{fmtD(closure.data.closed_at as string)} · {ops.person(closure.data.closed_by as string)}</span>
              <div className="grid gap-2 sm:grid-cols-3"><div>الميزانية: <b>{money(closure.data.budget_total as number)}</b></div><div>الفعلي: <b>{money(closure.data.actual_total as number)}</b></div><div>الانحراف: <b>{money(closure.data.variance as number)}</b></div>
                <div>مدفوعات مستحقة: <b>{money(closure.data.outstanding_payments as number)}</b></div><div>التزامات قائمة: <b>{money(closure.data.open_commitments as number)}</b></div></div>
              <p>{String(closure.data.closure_notes)}</p>
              {ops.can("finance.approve") && <Confirm label="إعادة الفتح" message="إعادة فتح السجلات المالية لهذا النطاق؟ يُسجل الإجراء في سجل التدقيق." onConfirm={async () => { const { error } = await sb().from("financial_closures").delete().eq("id", closure.data!.id as string); if (error) toast(error.message, "err"); refresh(); }} />}
            </>
          ) : !ops.can("finance.approve") ? <p className="text-muted">الإغلاق المالي يتطلب صلاحية الاعتماد المالي.</p> : (
            <>
              <p>الإغلاق المالي يثبّت الأرقام ويمنع إضافة مصروفات أو التزامات جديدة (يبقى تسجيل الدفع متاحًا). يتطلب عدم وجود مصروفات أو طلبات أو ميزانيات بانتظار الاعتماد.</p>
              <Field label="ملاحظات الإغلاق"><textarea className="input" value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
              <Confirm label="إغلاق مالي" message="تنفيذ الإغلاق المالي؟" className="btn-primary" onConfirm={async () => {
                const { error } = await sb().rpc("close_finance", { p_project: s.courseId ? null : s.projectId, p_course: s.courseId ?? null, p_notes: notes });
                if (error) return toast(error.message, "err");
                toast("تم الإغلاق المالي ✓"); refresh();
              }} />
            </>
          )}
        </div>
      )}
    </div>
  );
}
export { txt };
