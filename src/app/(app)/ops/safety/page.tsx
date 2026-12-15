"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryParam } from "@/lib/hooks";
import { useOps } from "@/lib/ops/data";
import { useAuth } from "@/lib/auth";
import { CA_STATUS, INVESTIGATION, LESSON_STATUS, QC_RESULT, RISK_STATUS, SEVERITY } from "@/lib/ops/labels";
import { PageHeader } from "@/components/ui";
import { Tabs } from "@/components/ops/ui";
import { Registry, type Row } from "@/components/ops/Registry";
import { CA_COLS, CA_FIELDS, LESSON_COLS, LESSON_FIELDS, QC_COLS, QC_FIELDS, RISK_COLS, RISK_FIELDS } from "@/components/ops/defs4";
import { INCIDENT_COLS, ReportIncident, incidentFields } from "@/components/ops/safety";
import { WeatherRules } from "@/components/ops/WeatherRules";

type T = "risks" | "incidents" | "actions" | "lessons" | "quality" | "weather";

export default function SafetyPage() {
  const ops = useOps();
  const router = useRouter();
  const me = useAuth().profile?.id;
  const [t, setT] = useState<T>((useQueryParam("tab") as T) || "risks");
  const sm = ops.can("safety.manage");
  return (
    <div className="space-y-4">
      <PageHeader title="السلامة والجودة" subtitle="سجل المخاطر، الحوادث (مقيدة)، الإجراءات التصحيحية، الدروس المستفادة، فحوصات الجودة" />
      <Tabs value={t} onChange={setT} tabs={[{ key: "risks", label: "سجل المخاطر" }, { key: "incidents", label: "الحوادث" }, { key: "actions", label: "الإجراءات التصحيحية" }, { key: "lessons", label: "الدروس المستفادة" }, { key: "quality", label: "فحوصات الجودة" }, { key: "weather", label: "قواعد الطقس" }]} />
      {t === "weather" && <WeatherRules />}
      {t === "risks" && <Registry savedViews table="risk_assessments" view="risk_register_v" fields={RISK_FIELDS} columns={RISK_COLS} order={[{ col: "risk_score", asc: false }]}
        statusKey="status" statusMap={RISK_STATUS} search={["activity_name", "hazard", "risk_code"]} extraFilter={{ key: "risk_level", label: "المستوى", options: { high: { label: "مرتفع" }, medium: { label: "متوسط" }, low: { label: "منخفض" } } }}
        defaults={{ status: "draft", likelihood: "3", severity: "3" }} canCreate={sm} canEdit={sm} canDelete={(r: Row) => sm && r.status === "draft"} addLabel="تقييم خطر" empty="لا توجد تقييمات مخاطر" />}
      {t === "incidents" && <Registry table="incidents" fields={incidentFields(false)} columns={[...INCIDENT_COLS.slice(0, 1), { label: "الكورس", render: (r, x) => <span className="text-xs">{x.ref("course_id", r.course_id)}</span> }, ...INCIDENT_COLS.slice(1)]}
        order={[{ col: "incident_datetime", asc: false }]} statusKey="investigation_status" statusMap={INVESTIGATION} extraFilter={{ key: "severity", label: "الشدة", options: SEVERITY }}
        search={["incident_code", "description"]} rowHref={(r) => `/ops/incident?id=${r.id}`} empty="لا توجد حوادث ظاهرة لك" emptyHint="الحوادث مقيدة: تظهر لأصحاب صلاحية الحوادث المقيدة ولمن بلّغ عنها."
        headerExtra={<span className="ms-auto"><ReportIncident onDone={(id) => router.push(`/ops/incident?id=${id}`)} /></span>} />}
      {t === "actions" && <Registry table="corrective_actions" fields={CA_FIELDS.map((f) => f.key === "source_type" ? { ...f, options: Object.fromEntries(Object.entries(f.options!).filter(([k]) => k !== "incident")) } : f)}
        columns={[...CA_COLS.slice(0, 2), { label: "الكورس", render: (r, x) => <span className="text-xs">{x.ref("course_id", r.course_id)}</span> }, ...CA_COLS.slice(2)]}
        order={[{ col: "due_date", nullsFirst: false }]} statusKey="status" statusMap={CA_STATUS} search={["description", "action_code"]} defaults={{ status: "open", source_type: "inspection" }}
        canCreate={sm || ops.can("quality.manage")} canEdit={(r: Row) => sm || ops.can("quality.manage") || r.owner_user_id === me} canDelete={(r: Row) => sm && r.status === "open"} addLabel="إجراء تصحيحي" empty="لا توجد إجراءات تصحيحية" />}
      {t === "lessons" && <Registry table="lessons_learned" fields={LESSON_FIELDS} columns={LESSON_COLS} statusKey="status" statusMap={LESSON_STATUS} search={["observation", "recommendation"]}
        defaults={{ status: "new", category: "operations" }} canCreate canEdit={(r: Row) => ops.can("quality.manage") || r.created_by === me} addLabel="درس مستفاد" empty="لا توجد دروس مستفادة" />}
      {t === "quality" && <Registry table="quality_checks" fields={QC_FIELDS} columns={QC_COLS} order={[{ col: "check_date", asc: false }]} statusKey="result" statusMap={QC_RESULT}
        defaults={{ check_type: "course_delivery", result: "pass", check_date: new Date().toISOString().slice(0, 10) }}
        canCreate={ops.can("quality.manage")} canEdit={ops.can("quality.manage")} canDelete={ops.can("quality.manage")} addLabel="فحص جودة" empty="لا توجد فحوصات جودة" />}
    </div>
  );
}
