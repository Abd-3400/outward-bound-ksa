"use client";
import Link from "next/link";
import { AlertTriangle, MapPin } from "lucide-react";
import { sb } from "@/lib/supabase";
import { useLoad, useOps } from "@/lib/ops/data";
import { useAuth } from "@/lib/auth";
import type { OpsCourse } from "@/lib/ops/types";
import { PERMIT, SITE_TYPE, money } from "@/lib/ops/labels";
import { Pill, fmtD } from "../ui";
import { Registry, type Row } from "../Registry";
import { LOG_COLS, LOG_FIELDS } from "../defs4";
import type { Tone } from "@/lib/ops/labels";

type Site = { id: string; site_code: string; name: string; type: string; address: string | null; capacity: number | null; permits_status: string; access_notes: string | null; safety_notes: string | null; latitude: number | null; longitude: number | null };
type Conflict = { course_id: string; course_code: string; name: string; start_date: string; days: number };
const M = (m: Record<string, { label: string; tone: Tone }>) => m;

export function Logistics({ course }: { course: OpsCourse }) {
  const ops = useOps();
  const me = useAuth().profile?.id;
  const site = useLoad<Site | null>(() => course.location_id ? sb().from("sites").select("*").eq("id", course.location_id).maybeSingle() : Promise.resolve({ data: null, error: null }), [course.location_id]);
  const conf = useLoad<Conflict[]>(() => sb().rpc("site_conflicts", { p_course: course.id }), [course.id, course.location_id]);
  const cost = useLoad<{ estimated_cost: number | null; actual_cost: number | null; status: string }[]>(() => sb().from("logistics_requirements").select("estimated_cost,actual_cost,status").eq("course_id", course.id), [course.id]);
  const s = site.data;
  const over = s?.capacity != null && course.planned_participants != null && course.planned_participants > s.capacity;
  const est = (cost.data ?? []).filter((r) => r.status !== "cancelled").reduce((a, r) => a + Number(r.estimated_cost ?? 0), 0);
  const act = (cost.data ?? []).filter((r) => r.status !== "cancelled").reduce((a, r) => a + Number(r.actual_cost ?? 0), 0);
  return (
    <div className="space-y-4">
      <div className="card p-4">
        <div className="mb-2 flex items-center gap-2"><MapPin className="h-4 w-4 text-navy" /><b>الموقع</b>{ops.can("sites.manage") && <Link className="ms-auto text-xs text-navy underline" href="/ops/sites">سجل المواقع</Link>}</div>
        {!course.location_id ? <p className="text-sm text-muted">لم يُحدَّد موقع لهذا الكورس. حدّده من «تعديل» في رأس الصفحة.</p> : !s ? <p className="text-sm text-muted">…</p> : (
          <div className="grid gap-3 text-sm sm:grid-cols-3">
            <div><div className="text-xs text-muted">الموقع</div><b>{s.name}</b> <span className="text-xs text-muted">{s.site_code}</span></div>
            <div><div className="text-xs text-muted">النوع</div><Pill map={M(SITE_TYPE)} value={s.type} /></div>
            <div><div className="text-xs text-muted">التصاريح</div><Pill map={M(PERMIT)} value={s.permits_status} /></div>
            <div><div className="text-xs text-muted">الطاقة / المخطط</div><span className={over ? "font-bold text-danger" : ""}>{s.capacity ?? "—"} / {course.planned_participants ?? "—"}</span></div>
            <div className="sm:col-span-2"><div className="text-xs text-muted">العنوان</div>{s.address ?? "—"} {s.latitude ? <a className="text-navy underline" target="_blank" rel="noreferrer" href={`https://maps.google.com/?q=${s.latitude},${s.longitude}`}>خريطة</a> : null}</div>
            {s.access_notes && <div className="sm:col-span-3"><div className="text-xs text-muted">الوصول</div>{s.access_notes}</div>}
            {s.safety_notes && <div className="sm:col-span-3"><div className="text-xs text-muted">ملاحظات السلامة</div>{s.safety_notes}</div>}
          </div>
        )}
        {over && <p className="mt-2 flex items-center gap-1 text-sm text-danger"><AlertTriangle className="h-4 w-4" /> عدد المشاركين المخطط يتجاوز طاقة الموقع.</p>}
        {s && ["pending", "expired", "rejected"].includes(s.permits_status) && <p className="mt-2 flex items-center gap-1 text-sm text-warn"><AlertTriangle className="h-4 w-4" /> تصاريح الموقع غير مكتملة.</p>}
        {!!conf.data?.length && (
          <div className="mt-2 rounded-xl bg-danger/5 p-2 text-sm text-danger">
            <div className="flex items-center gap-1 font-semibold"><AlertTriangle className="h-4 w-4" /> الموقع محجوز لكورسات أخرى في نفس الفترة:</div>
            {conf.data.map((c) => <div key={c.course_id}><Link className="underline" href={`/ops/course?id=${c.course_id}`}>{c.course_code} {c.name}</Link> · {fmtD(c.start_date)} ({c.days} أيام)</div>)}
          </div>
        )}
      </div>
      <div className="flex flex-wrap gap-3 text-sm">
        <span className="card px-3 py-2">التكلفة التقديرية: <b>{money(est)}</b></span>
        <span className="card px-3 py-2">الفعلية حتى الآن: <b>{money(act)}</b></span>
        <span className="text-xs text-muted self-center">تقديرات تشغيلية؛ الأرقام المالية المعتمدة في تبويب المالية.</span>
      </div>
      <Registry title="متطلبات اللوجستيات" table="logistics_requirements" scope={{ course_id: course.id }}
        fields={LOG_FIELDS} columns={LOG_COLS} defaults={{ status: "pending", category: "transportation" }}
        order={[{ col: "due_date", nullsFirst: false }, { col: "created_at" }]} search={["description"]}
        canCreate={ops.can("logistics.manage")} canEdit={(r: Row) => ops.can("logistics.manage") || r.responsible_user_id === me}
        canDelete={ops.can("logistics.manage")} addLabel="متطلب" empty="لا توجد متطلبات لوجستية بعد"
        emptyHint="أضف النقل والسكن والإعاشة والمياه والتصاريح لهذا الكورس" onSaved={() => void cost.reload()} />
    </div>
  );
}
