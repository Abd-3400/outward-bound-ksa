"use client";
import { useOps } from "@/lib/ops/data";
import { useAuth } from "@/lib/auth";
import { DEV_AREA, INIT_STATUS } from "@/lib/ops/labels";
import { PageHeader } from "@/components/ui";
import { Empty } from "@/components/ops/ui";
import { Registry, type Row } from "@/components/ops/Registry";
import { INIT_COLS, INIT_FIELDS } from "@/components/ops/internal";

/** Development Center: internal improvement initiatives across the nine development areas. */
export default function DevelopmentPage() {
  const ops = useOps();
  const me = useAuth().profile?.id;
  const manage = ops.can("development.manage");
  if (ops.ready && !ops.can("development.view") && !manage && !ops.hasAccess) return <Empty title="ليست لديك صلاحية مركز التطوير" />;
  return (
    <div className="space-y-4">
      <PageHeader title="مركز التطوير" subtitle="مبادرات التطوير الداخلي: العمليات، البرامج، المدربون، السلامة، المواقع، الأصول، الجودة، المؤشرات والتقنية" />
      <Registry table="development_initiatives" view="initiatives_v" fields={INIT_FIELDS} columns={INIT_COLS} savedViews softDelete order={[{ col: "target_date", nullsFirst: false }]}
        statusKey="status" statusMap={INIT_STATUS} extraFilter={{ key: "development_area", label: "المجال", options: DEV_AREA }} search={["title", "initiative_code", "objective"]}
        defaults={{ development_area: "PROCESS", priority: "medium", status: "backlog", progress_method: "tasks" }}
        canCreate={manage} canEdit={(r: Row) => manage || r.owner_user_id === me} canDelete={manage}
        addLabel="مبادرة" empty="لا توجد مبادرات تطوير" emptyHint="أنشئ مبادرة واربط بها المهام والمخرجات والميزانية." />
    </div>
  );
}
