"use client";
import { sb } from "@/lib/supabase";
import { useLoad, useOps } from "@/lib/ops/data";
import type { AuditRow, TaskHistory } from "@/lib/ops/types";
import { ENTITY_LABELS, HISTORY_FIELDS, TASK_STATUS } from "@/lib/ops/labels";
import { Spinner } from "@/components/brand";
import { Empty, fmtDT } from "./ui";

const ACTIONS: Record<string, string> = { insert: "إنشاء", update: "تعديل", delete: "حذف" };
const HIDE = new Set(["updated_at", "updated_by", "last_update", "status_reason", "created_at", "created_by", "id"]);

/** Activity for a project (audit trail for auditors/admins, task history for everyone who can see the tasks). */
export function ActivityLog({ projectId, courseId }: { projectId?: string; courseId?: string }) {
  const ops = useOps();
  const full = ops.can("audit.view");
  const key = courseId ?? projectId!;
  const col = courseId ? "course_id" : "project_id";
  const audit = useLoad<AuditRow[]>(() => full
    ? sb().from("audit_log").select("*").or(`entity_id.eq.${key},details->new->>${col}.eq.${key},details->old->>${col}.eq.${key}`).order("created_at", { ascending: false }).limit(150)
    : Promise.resolve({ data: [], error: null }), [key, full]);
  const hist = useLoad<(TaskHistory & { tasks: { title: string; task_code: string } })[]>(() =>
    sb().from("task_history").select("*, tasks!inner(title,task_code,project_id,course_id)").eq(`tasks.${col}`, key).order("changed_at", { ascending: false }).limit(150) as never, [key]);
  if ((full && !audit.data) || !hist.data) return <Spinner />;
  const val = (f: string, v: unknown) => {
    if (v == null || v === "") return "—";
    if (f === "status" && typeof v === "string" && v in TASK_STATUS) return TASK_STATUS[v as keyof typeof TASK_STATUS].label;
    if (f.endsWith("department_id")) return ops.dept(String(v));
    if (f.endsWith("role_id")) return ops.title(String(v));
    if (f.endsWith("user_id")) return ops.person(String(v));
    return String(v).slice(0, 80);
  };
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <div className="card p-4">
        <h3 className="mb-2 text-sm font-bold">تحديثات المهام</h3>
        {!hist.data.length ? <p className="text-sm text-muted">لا توجد تحديثات بعد.</p> : (
          <ul className="space-y-2 text-xs">
            {hist.data.map((h) => (
              <li key={h.id} className="border-b border-sand pb-2">
                <div><b>{h.tasks.title}</b> <span className="text-muted" dir="ltr">{h.tasks.task_code}</span></div>
                <div>{HISTORY_FIELDS[h.field] ?? h.field}: {h.field === "created" ? val("status", h.new_value) : <>{val(h.field, h.old_value)} ← {val(h.field, h.new_value)}</>}{h.reason && <span className="text-muted"> · {h.reason}</span>}</div>
                <div className="text-muted">{fmtDT(h.changed_at)} · {ops.person(h.changed_by)}</div>
              </li>
            ))}
          </ul>
        )}
      </div>
      {full ? (
        <div className="card p-4">
          <h3 className="mb-2 text-sm font-bold">سجل التدقيق</h3>
          {!audit.data!.length ? <p className="text-sm text-muted">لا يوجد.</p> : (
            <ul className="space-y-2 text-xs">
              {audit.data!.map((a) => {
                const n = a.details?.new ?? {}; const o = a.details?.old ?? {};
                const keys = Object.keys(n).filter((k) => !HIDE.has(k)).slice(0, 6);
                return (
                  <li key={a.id} className="border-b border-sand pb-2">
                    <div><b>{ACTIONS[a.action.split(":")[0]] ?? a.action}</b> {ENTITY_LABELS[a.entity] ?? a.entity} <span className="text-muted">· {fmtDT(a.created_at)} · {ops.person(a.user_id)}</span></div>
                    {a.action.startsWith("update") && keys.map((k) => <div key={k} className="text-muted">{k}: {val(k, o[k])} ← {val(k, n[k])}</div>)}
                    {a.action.startsWith("insert") && <div className="text-muted">{String(n.title ?? n.project_name ?? n.name ?? n.requirement ?? "")}</div>}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : <Empty title="سجل التدقيق الكامل" hint="متاح لمن يملك صلاحية عرض سجل التدقيق." />}
    </div>
  );
}
