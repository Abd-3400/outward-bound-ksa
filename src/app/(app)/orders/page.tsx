"use client";
import Link from "next/link";
import { useState } from "react";
import { Plus } from "lucide-react";
import { useAuth } from "@/lib/auth";
import { useCached } from "@/lib/hooks";
import { sb } from "@/lib/supabase";
import type { Course, EquipmentOrder, OrderStatus } from "@/lib/types";
import { STATUS_LABELS, STATUS_STEPS } from "@/lib/constants";
import { Badge, Modal, PageHeader } from "@/components/ui";
import { EmptyState, Spinner } from "@/components/brand";
import { fmtDate } from "@/lib/format";

const TONE: Record<OrderStatus, "desert" | "navy" | "warn" | "forest"> = { issued: "desert", received: "navy", returned: "warn", verified: "forest" };

export default function OrdersPage() {
  const { profile } = useAuth();
  const [filter, setFilter] = useState<OrderStatus | "open" | "all">("open");
  const [pick, setPick] = useState(false);
  const orders = useCached<EquipmentOrder[]>("orders:all", () => sb().from("equipment_orders").select("*").order("created_at", { ascending: false }), { table: "equipment_orders", pk: ["id"] });
  const courses = useCached<Course[]>("courses:all", () => sb().from("courses").select("*").order("start_date", { ascending: false }));
  if (!profile) return null;
  const canIssue = profile.role === "admin" || profile.role === "warehouse";
  const cmap = new Map((courses.data ?? []).map((c) => [c.id, c]));
  let list = orders.data ?? [];
  if (profile.role === "trainer") list = list.filter((o) => cmap.get(o.course_id)?.trainer_id === profile.id);
  if (filter === "open") list = list.filter((o) => o.status !== "verified");
  else if (filter !== "all") list = list.filter((o) => o.status === filter);
  const withOrder = new Set((orders.data ?? []).map((o) => o.course_id));
  const available = (courses.data ?? []).filter((c) => c.status === "active" && !withOrder.has(c.id));

  return (
    <div>
      <PageHeader title="طلبات المعدات" subtitle="صرف · استلام · إرجاع · مطابقة"
        actions={canIssue && <button className="btn-accent btn-sm" onClick={() => setPick(true)}><Plus className="h-4 w-4" /> صرف لدورة</button>} />
      <div className="mb-4 flex gap-2 overflow-x-auto">
        {(["open", ...STATUS_STEPS, "all"] as const).map((f) => (
          <button key={f} onClick={() => setFilter(f)} className={`chip whitespace-nowrap ${filter === f ? "bg-navy text-white" : "bg-white"}`}>
            {f === "open" ? "مفتوحة" : f === "all" ? "الكل" : STATUS_LABELS[f]}
          </button>
        ))}
      </div>
      {orders.loading && !orders.data ? <Spinner /> : list.length === 0 ? <EmptyState title="لا توجد طلبات هنا" /> : (
        <div className="grid gap-2 md:grid-cols-2">
          {list.map((o) => {
            const c = cmap.get(o.course_id);
            return (
              <Link key={o.id} href={`/order?id=${o.id}`} className="card flex items-center justify-between p-4">
                <div>
                  <div className="font-semibold">{c?.name ?? "دورة"}</div>
                  <div className="text-xs text-muted">صُرف {fmtDate(o.issued_at)}</div>
                </div>
                <Badge tone={TONE[o.status]}>{STATUS_LABELS[o.status]}</Badge>
              </Link>
            );
          })}
        </div>
      )}
      <Modal open={pick} onClose={() => setPick(false)} title="اختر الدورة">
        {available.length === 0 ? <p className="text-sm text-muted">كل الدورات النشطة لديها طلب معدات.</p> : (
          <div className="space-y-2">
            {available.map((c) => (
              <Link key={c.id} href={`/order?course=${c.id}`} className="flex items-center justify-between rounded-2xl bg-sand-light p-3">
                <span className="font-semibold">{c.name}</span>
                <span className="text-xs text-muted">{fmtDate(c.start_date)}</span>
              </Link>
            ))}
          </div>
        )}
      </Modal>
    </div>
  );
}
