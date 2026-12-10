"use client";
import { useState } from "react";
import { RoleGate } from "@/components/AppShell";
import { useCached } from "@/lib/hooks";
import { sb } from "@/lib/supabase";
import type { Profile } from "@/lib/types";
import { PageHeader } from "@/components/ui";
import { Spinner } from "@/components/brand";
import { fmtDate } from "@/lib/format";

const ENTITY: Record<string, string> = {
  equipment_orders: "طلب معدات", order_lines: "صنف في طلب", courses: "دورة", participants: "مشارك", items: "صنف مخزون", reports: "تقرير", team_days: "يوم تقييم",
};
const OP: Record<string, string> = { insert: "إضافة", update: "تعديل", delete: "حذف" };

export default function AuditPage() {
  return <RoleGate roles={["admin", "warehouse"]}><Audit /></RoleGate>;
}

function Audit() {
  const [entity, setEntity] = useState("all");
  const log = useCached<{ id: number; entity: string; entity_id: string; action: string; user_id: string | null; created_at: string }[]>(
    "audit:" + entity,
    () => {
      let q = sb().from("audit_log").select("id,entity,entity_id,action,user_id,created_at").order("created_at", { ascending: false }).limit(300);
      if (entity !== "all") q = q.eq("entity", entity);
      return q;
    },
  );
  const people = useCached<Profile[]>("profiles", () => sb().from("profiles").select("*"));
  return (
    <div>
      <PageHeader title="سجل العمليات" subtitle="كل إجراء مع المستخدم والوقت" back="/" />
      <div className="mb-4 flex gap-2 overflow-x-auto">
        {["all", ...Object.keys(ENTITY)].map((e) => (
          <button key={e} onClick={() => setEntity(e)} className={`chip whitespace-nowrap ${entity === e ? "bg-navy text-white" : "bg-white"}`}>{e === "all" ? "الكل" : ENTITY[e]}</button>
        ))}
      </div>
      {!log.data ? <Spinner /> : (
        <div className="card divide-y divide-sand">
          {log.data.map((r) => {
            const [op, st] = r.action.split(":");
            return (
              <div key={r.id} className="flex items-center justify-between gap-2 p-3 text-sm">
                <div>
                  <b>{OP[op] ?? op}</b> {ENTITY[r.entity] ?? r.entity}{st ? ` ← ${st}` : ""}
                  <div className="text-xs text-muted">{people.data?.find((p) => p.id === r.user_id)?.full_name ?? "النظام"}</div>
                </div>
                <span className="shrink-0 text-xs text-muted">{fmtDate(r.created_at, true)}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
