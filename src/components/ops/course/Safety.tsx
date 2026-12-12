"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useOps } from "@/lib/ops/data";
import { useAuth } from "@/lib/auth";
import { RISK_STATUS } from "@/lib/ops/labels";
import { Tabs } from "../ui";
import { Registry, type Row } from "../Registry";
import { CA_COLS, CA_FIELDS, LESSON_COLS, LESSON_FIELDS, QC_COLS, QC_FIELDS, RISK_COLS, RISK_FIELDS } from "../defs4";
import { EmergencyPlans, INCIDENT_COLS, ReportIncident, incidentFields } from "../safety";

type T = "risks" | "plan" | "incidents" | "actions" | "lessons" | "quality";

export function Safety({ courseId }: { courseId: string }) {
  const ops = useOps();
  const router = useRouter();
  const me = useAuth().profile?.id;
  const [t, setT] = useState<T>("risks");
  const [n, setN] = useState(0);
  const noCourse = <F extends { key: string }>(f: F[]) => f.filter((x) => x.key !== "course_id");
  return (
    <div className="space-y-3">
      <Tabs value={t} onChange={setT} tabs={[{ key: "risks", label: "تقييم المخاطر" }, { key: "plan", label: "خطة الطوارئ" }, { key: "incidents", label: "الحوادث" }, { key: "actions", label: "الإجراءات التصحيحية" }, { key: "lessons", label: "الدروس المستفادة" }, { key: "quality", label: "فحوصات الجودة" }]} />
      {t === "risks" && <Registry table="risk_assessments" view="risk_register_v" scope={{ course_id: courseId }} fields={noCourse(RISK_FIELDS)} columns={RISK_COLS.filter((c) => c.label !== "الكورس")}
        order={[{ col: "risk_score", asc: false }]} statusKey="status" statusMap={RISK_STATUS} search={["activity_name", "hazard"]} defaults={{ status: "draft", likelihood: "3", severity: "3" }}
        canCreate={ops.can("safety.manage")} canEdit={ops.can("safety.manage")} canDelete={(r: Row) => ops.can("safety.manage") && r.status === "draft"} addLabel="تقييم خطر" empty="لا توجد تقييمات مخاطر لهذا الكورس" />}
      {t === "plan" && <EmergencyPlans courseId={courseId} />}
      {t === "incidents" && <Registry table="incidents" scope={{ course_id: courseId }} fields={incidentFields(true)} columns={INCIDENT_COLS} deps={[n]}
        order={[{ col: "incident_datetime", asc: false }]} rowHref={(r) => `/ops/incident?id=${r.id}`} empty="لا توجد حوادث ظاهرة لك في هذا الكورس"
        emptyHint="الحوادث مقيدة الاطلاع: تظهر لمسؤولي السلامة ولمن بلّغ عنها." headerExtra={<span className="ms-auto"><ReportIncident courseId={courseId} onDone={(id) => { setN(n + 1); router.push(`/ops/incident?id=${id}`); }} /></span>} />}
      {t === "actions" && <Registry table="corrective_actions" scope={{ course_id: courseId }} fields={noCourse(CA_FIELDS).map((f) => f.key === "source_type" ? { ...f, options: Object.fromEntries(Object.entries(f.options!).filter(([k]) => k !== "incident")) } : f)} columns={CA_COLS}
        order={[{ col: "due_date", nullsFirst: false }]} defaults={{ status: "open", source_type: "inspection" }} canCreate={ops.can("safety.manage") || ops.can("quality.manage")}
        canEdit={(r: Row) => ops.can("safety.manage") || ops.can("quality.manage") || r.owner_user_id === me} canDelete={(r: Row) => ops.can("safety.manage") && r.status === "open"} addLabel="إجراء تصحيحي" empty="لا توجد إجراءات تصحيحية" emptyHint="إجراءات الحوادث تُضاف من صفحة الحادث." />}
      {t === "lessons" && <Registry table="lessons_learned" scope={{ course_id: courseId }} fields={noCourse(LESSON_FIELDS)} columns={LESSON_COLS.filter((c) => c.label !== "الكورس")}
        defaults={{ status: "new", category: "operations" }} canCreate canEdit={(r: Row) => ops.can("quality.manage") || r.created_by === me} addLabel="درس مستفاد" empty="لا توجد دروس مستفادة بعد" />}
      {t === "quality" && <Registry table="quality_checks" scope={{ course_id: courseId }} fields={noCourse(QC_FIELDS)} columns={QC_COLS.filter((c) => c.label !== "الكورس")}
        order={[{ col: "check_date", asc: false }]} defaults={{ check_type: "course_delivery", result: "pass", check_date: new Date().toISOString().slice(0, 10) }}
        canCreate={ops.can("quality.manage")} canEdit={ops.can("quality.manage")} canDelete={ops.can("quality.manage")} addLabel="فحص جودة" empty="لا توجد فحوصات جودة" />}
    </div>
  );
}
