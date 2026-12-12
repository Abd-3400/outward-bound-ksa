"use client";
import { useState } from "react";
import { sb } from "@/lib/supabase";
import { useQueryParam } from "@/lib/hooks";
import { useOps } from "@/lib/ops/data";
import { useAuth } from "@/lib/auth";
import { IR_STATUS, IR_TYPE, MEETING_STATUS, MEETING_TYPE, SOP_CAT, SOP_STATUS } from "@/lib/ops/labels";
import { PageHeader, useToast } from "@/components/ui";
import { Empty, Tabs } from "@/components/ops/ui";
import { Registry, type Row } from "@/components/ops/Registry";
import { Act, DecisionsPanel, IR_COLS, IR_FIELDS, IssuesPanel, MEETING_COLS, MEETING_FIELDS, RULE_COLS, RULE_FIELDS, SOP_COLS, SOP_FIELDS } from "@/components/ops/internal";

type T = "requests" | "recurring" | "meetings" | "issues" | "decisions" | "sops";

/** Internal operations: requests between departments, recurring work, meetings, blockers, decisions and the SOP register. */
export default function InternalPage() {
  const ops = useOps();
  const toast = useToast();
  const me = useAuth().profile?.id;
  const myDept = ops.people.find((p) => p.id === me)?.department_id ?? null;
  const manage = ops.can("internal.manage");
  const [t, setT] = useState<T>((useQueryParam("tab") as T) || "requests");
  const [gen, setGen] = useState(0);
  if (ops.ready && !ops.hasAccess) return <Empty title="ليست لديك صلاحية الأعمال الداخلية" />;
  const generate = async (rule?: string) => {
    const { data, error } = await sb().rpc("generate_recurring_tasks", rule ? { p_rule: rule } : {});
    if (error) return toast(error.message, "err");
    toast(data ? `أُنشئت ${data} مهمة ✓` : "لا توجد مهام مستحقة للتوليد الآن", data ? "ok" : "warn"); setGen((g) => g + 1);
  };
  const handler = (r: Row) => manage || r.responsible_user_id === me || r.responsible_department_id === myDept;
  return (
    <div className="space-y-4">
      <PageHeader title="الأعمال الداخلية" subtitle="الطلبات بين الأقسام، المهام الدورية، الاجتماعات والقرارات، سجل العوائق، ودليل الإجراءات التشغيلية" />
      <Tabs value={t} onChange={setT} tabs={[
        { key: "requests", label: "الطلبات الداخلية" }, { key: "recurring", label: "المهام الدورية" }, { key: "meetings", label: "الاجتماعات" },
        { key: "issues", label: "سجل العوائق" }, { key: "decisions", label: "سجل القرارات" }, { key: "sops", label: "دليل الإجراءات (SOP)" },
      ]} />
      {t === "requests" && <Registry table="internal_requests" savedViews fields={IR_FIELDS} columns={IR_COLS} order={[{ col: "created_at", asc: false }]}
        statusKey="status" statusMap={IR_STATUS} extraFilter={{ key: "request_type", label: "النوع", options: IR_TYPE }} search={["title", "request_code", "description"]}
        defaults={{ request_type: "support", priority: "medium" }} canCreate canEdit={(r: Row) => handler(r) || (r.requester_user_id === me && r.status === "new")}
        canDelete={(r: Row) => r.requester_user_id === me && r.status === "new"} addLabel="طلب"
        actions={(r, x) => {
          const id = String(r.id); const st = String(r.status);
          if (["completed", "rejected", "cancelled"].includes(st)) return null;
          if (!handler(r)) return r.requester_user_id === me ? <Act table="internal_requests" id={id} label="إلغاء الطلب" patch={{ status: "cancelled" }} onDone={x.reload} message="إلغاء هذا الطلب؟" /> : null;
          return <>
            {st === "new" && <Act table="internal_requests" id={id} label="قبول" patch={{ status: "accepted", responsible_user_id: r.responsible_user_id ?? me }} onDone={x.reload} message="قبول الطلب وإسناده إليك إن لم يكن له مسؤول؟" />}
            {["new", "accepted", "waiting"].includes(st) && <Act table="internal_requests" id={id} label="بدء المعالجة" patch={{ status: "in_progress" }} onDone={x.reload} message="بدء معالجة الطلب؟" />}
            <Act table="internal_requests" id={id} label="إنجاز" className="btn-primary btn-sm" patch={{ status: "completed" }} onDone={x.reload} ask={[{ key: "resolution", label: "نتيجة المعالجة", required: true }]} />
            <Act table="internal_requests" id={id} label="رفض" className="btn-ghost btn-sm text-danger" patch={{ status: "rejected" }} onDone={x.reload} ask={[{ key: "resolution", label: "سبب الرفض", required: true }]} />
          </>;
        }}
        empty="لا توجد طلبات داخلية" emptyHint="اطلب دعمًا من قسم آخر (صيانة، شراء، تقنية…) وتابع حالته هنا." />}
      {t === "recurring" && <Registry table="recurring_task_rules" view="recurring_rules_v" fields={RULE_FIELDS} columns={RULE_COLS} order={[{ col: "title" }]} search={["title"]}
        deps={[gen]} defaults={{ frequency: "weekly", interval_count: 1, lead_days: 3, priority: "medium", is_active: true, department_id: myDept }}
        canCreate={manage} canEdit={manage} canDelete={manage}
        headerExtra={manage ? <button className="btn-ghost btn-sm" onClick={() => generate()}>توليد المهام المستحقة الآن</button> : undefined}
        actions={(r) => manage && r.is_active ? <button className="btn-ghost btn-sm" onClick={() => generate(String(r.id))}>توليد</button> : null}
        addLabel="مهمة دورية" empty="لا توجد مهام دورية" emptyHint="مثال: جرد المستودع الشهري، فحص المركبات كل أسبوعين، تحديث تقرير الأداء. تُنشأ المهمة تلقائيًا قبل استحقاقها، وعند إنجازها تُنشأ التالية." />}
      {t === "meetings" && <Registry table="meetings" fields={MEETING_FIELDS} columns={MEETING_COLS} order={[{ col: "meeting_date", asc: false }]}
        statusKey="status" statusMap={MEETING_STATUS} extraFilter={{ key: "meeting_type", label: "النوع", options: MEETING_TYPE }} search={["title", "meeting_code"]}
        defaults={{ meeting_type: "weekly_ops", status: "scheduled", organizer_user_id: me, department_id: myDept }} canCreate
        canEdit={(r: Row) => manage || r.organizer_user_id === me || r.created_by === me} canDelete={(r: Row) => (manage || r.created_by === me) && r.status === "scheduled"}
        onSaved={(id) => { if (id) window.location.href = `/ops/meeting?id=${id}`; }}
        addLabel="اجتماع" empty="لا توجد اجتماعات" />}
      {t === "issues" && <IssuesPanel scope={{}} />}
      {t === "decisions" && <DecisionsPanel />}
      {t === "sops" && <Registry table="sop_documents" view="sop_register_v" fields={SOP_FIELDS} columns={SOP_COLS} order={[{ col: "title" }]}
        statusKey="status" statusMap={SOP_STATUS} extraFilter={{ key: "category", label: "الفئة", options: SOP_CAT }} search={["title", "document_code", "summary"]}
        defaults={{ category: "operations", version: "1.0", status: "draft", owner_department_id: myDept }}
        canCreate={ops.can("development.manage") || manage} canEdit={(r: Row) => ["draft", "under_review"].includes(String(r.status)) && (ops.can("development.manage") || r.created_by === me)}
        canDelete={(r: Row) => r.status === "draft" && (ops.can("development.manage") || r.created_by === me)} softDelete
        actions={(r, x) => {
          const id = String(r.id); const st = String(r.status);
          const approver = ops.can("sops.approve") && r.created_by !== me;
          return <>
            {st === "draft" && r.created_by === me && <Act table="sop_documents" id={id} label="إرسال للمراجعة" patch={{ status: "under_review" }} onDone={x.reload} message="إرسال الإجراء للمراجعة والاعتماد؟" />}
            {["draft", "under_review"].includes(st) && approver && <Act table="sop_documents" id={id} label="اعتماد" className="btn-primary btn-sm" patch={{ status: "approved" }} onDone={x.reload} message="اعتماد هذا الإجراء؟ لن يمكن تعديله بعد الاعتماد." />}
            {st === "approved" && ops.can("sops.approve") && <Act table="sop_documents" id={id} label="نشر" className="btn-primary btn-sm" patch={{ status: "published" }} onDone={x.reload} message="نشر الإجراء لكل المستخدمين؟ يُلغى الإصدار السابق إن وُجد." />}
            {["approved", "published"].includes(st) && (ops.can("development.manage") || manage) && <NewVersion row={r} onDone={x.reload} />}
          </>;
        }}
        addLabel="إجراء" empty="لا توجد إجراءات تشغيلية" />}
    </div>
  );
}

function NewVersion({ row, onDone }: { row: Row; onDone: () => void }) {
  const toast = useToast();
  const make = async () => {
    const v = String(row.version ?? "1.0"); const n = Number(v.split(".")[0]) || 1;
    const { error } = await sb().from("sop_documents").insert({
      title: row.title, category: row.category, version: `${n + 1}.0`, summary: row.summary, document_url: row.document_url,
      owner_department_id: row.owner_department_id, owner_role_id: row.owner_role_id, initiative_id: row.initiative_id, supersedes_id: row.id,
    }).select("id").single();
    if (error) return toast(error.message, "err");
    toast("أُنشئ إصدار جديد كمسودة ✓"); onDone();
  };
  return <button className="btn-ghost btn-sm" onClick={make}>إصدار جديد</button>;
}
