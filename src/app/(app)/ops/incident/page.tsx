"use client";
import { Attachments } from "@/components/ops/Attachments";
import { useState } from "react";
import Link from "next/link";
import { Lock } from "lucide-react";
import { sb } from "@/lib/supabase";
import { useQueryParam } from "@/lib/hooks";
import { useLoad, useOps } from "@/lib/ops/data";
import { INVESTIGATION, SEVERITY } from "@/lib/ops/labels";
import { Field, PageHeader, useToast } from "@/components/ui";
import { Spinner } from "@/components/brand";
import { Crumbs, Empty, Pill, fmtDT } from "@/components/ops/ui";
import { Registry, type Row } from "@/components/ops/Registry";
import { CA_COLS, CA_FIELDS } from "@/components/ops/defs4";
import { useAuth } from "@/lib/auth";
import type { Tone } from "@/lib/ops/labels";

type Inc = Row & {
  id: string; incident_code: string; course_id: string | null; incident_datetime: string; incident_type: string; severity: string; description: string;
  immediate_action: string | null; persons_involved: string | null; location_detail: string | null; reported_by: string; investigation_status: string;
  root_cause: string | null; corrective_action: string | null; closure_notes: string | null; closed_at: string | null; closed_by: string | null;
  restricted_access: boolean; responsible_user_id: string | null; responsible_role_id: string | null;
  weather: { day: string; temp_max: number | null; temp_min: number | null; precip_mm: number | null; wind_kmh: number | null; gust_kmh: number | null; thunder: boolean } | null;
  courses: { course_code: string; name: string } | null; incident_types: { name_ar: string } | null; sites: { name: string } | null;
};
const M = (m: Record<string, { label: string; tone: Tone }>) => m;

export default function IncidentPage() {
  const id = useQueryParam("id");
  const ops = useOps();
  const toast = useToast();
  const me = useAuth().profile?.id;
  const inc = useLoad<Inc | null>(() => sb().from("incidents").select("*, courses(course_code,name), incident_types(name_ar), sites(name)").eq("id", id!).maybeSingle(), [id]);
  const [f, setF] = useState<Row | null>(null);
  if (inc.loading && !inc.data) return <Spinner />;
  const x = inc.data;
  if (!x) return <Empty title="الحادث غير موجود أو ليست لديك صلاحية الاطلاع عليه" hint="بيانات الحوادث مقيدة لمسؤولي السلامة ولمن بلّغ عنها." />;
  const canManage = ops.can("safety.manage");
  const form = f ?? x;
  const save = async (extra: Row = {}) => {
    const v = { investigation_status: form.investigation_status, root_cause: form.root_cause || null, corrective_action: form.corrective_action || null, closure_notes: form.closure_notes || null,
      responsible_user_id: form.responsible_user_id || null, responsible_role_id: form.responsible_role_id || null, restricted_access: !!form.restricted_access, ...extra };
    const { data, error } = await sb().from("incidents").update(v).eq("id", x.id).select("id");
    if (error) return toast(error.message, "err");
    if (!data?.length) return toast("ليست لديك صلاحية", "err");
    toast("تم الحفظ ✓"); setF(null); void inc.reload();
  };
  const set = (k: string, v: unknown) => setF({ ...form, [k]: v });
  return (
    <div className="space-y-4">
      <Crumbs items={[{ label: "السلامة والجودة", href: "/ops/safety" }, { label: "الحوادث", href: "/ops/safety?tab=incidents" }, { label: x.incident_code }]} />
      <PageHeader title={`حادث ${x.incident_code}`} subtitle={`${x.incident_types?.name_ar ?? x.incident_type} · ${fmtDT(x.incident_datetime)}`} />
      <div className="flex flex-wrap items-center gap-2"><Pill map={M(SEVERITY)} value={x.severity} /><Pill map={M(INVESTIGATION)} value={x.investigation_status} />
        {x.restricted_access && <span className="flex items-center gap-1 text-xs text-muted"><Lock className="h-3 w-3" /> مقيد الاطلاع</span>}
        {x.course_id && <Link className="text-sm text-navy underline" href={`/ops/course?id=${x.course_id}`}>{x.courses?.course_code} {x.courses?.name}</Link>}
      </div>
      <div className="card grid gap-3 p-4 text-sm sm:grid-cols-2">
        <I k="المكان" v={[x.sites?.name, x.location_detail].filter(Boolean).join(" · ")} /><I k="المبلّغ" v={ops.person(x.reported_by)} />
        <div className="sm:col-span-2"><I k="الوصف" v={x.description} /></div>
        <I k="الإجراء الفوري" v={x.immediate_action} /><I k="الأشخاص المعنيون" v={x.persons_involved} />
        {x.closed_at && <I k="أُغلق" v={`${fmtDT(x.closed_at)} · ${ops.person(x.closed_by)}`} />}
        {x.weather && <div className="sm:col-span-2"><I k="الطقس يوم الحادث (من التوقعات)" v={`العظمى ${x.weather.temp_max ?? "—"}° · الصغرى ${x.weather.temp_min ?? "—"}° · أمطار ${x.weather.precip_mm ?? 0} مم · رياح ${x.weather.wind_kmh ?? "—"} كم/س (هبات ${x.weather.gust_kmh ?? "—"})${x.weather.thunder ? " · عواصف رعدية" : ""}`} /></div>}
      </div>
      <div className="card space-y-3 p-4">
        <h3 className="font-bold text-navy">التحقيق والإغلاق</h3>
        {!canManage ? (
          <div className="grid gap-2 text-sm sm:grid-cols-2"><I k="المسؤول" v={x.responsible_user_id ? ops.person(x.responsible_user_id) : ops.title(x.responsible_role_id)} /><I k="السبب الجذري" v={x.root_cause} /><I k="الإجراء التصحيحي" v={x.corrective_action} /><I k="ملاحظات الإغلاق" v={x.closure_notes} /></div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="حالة التحقيق"><select className="input" value={String(form.investigation_status)} onChange={(e) => set("investigation_status", e.target.value)}>{Object.entries(INVESTIGATION).map(([k, o]) => <option key={k} value={k}>{o.label}</option>)}</select></Field>
            <Field label="المسؤول عن المتابعة"><select className="input" value={String(form.responsible_user_id ?? "")} onChange={(e) => set("responsible_user_id", e.target.value)}><option value="">—</option>{ops.people.filter((p) => p.active).map((p) => <option key={p.id} value={p.id}>{p.full_name}</option>)}</select></Field>
            <div className="sm:col-span-2"><Field label="السبب الجذري"><textarea className="input" value={String(form.root_cause ?? "")} onChange={(e) => set("root_cause", e.target.value)} /></Field></div>
            <div className="sm:col-span-2"><Field label="ملخص الإجراء التصحيحي"><textarea className="input" value={String(form.corrective_action ?? "")} onChange={(e) => set("corrective_action", e.target.value)} /></Field></div>
            <div className="sm:col-span-2"><Field label="ملاحظات الإغلاق" hint="الإغلاق يتطلب السبب الجذري وملاحظات الإغلاق والتحقق من كل الإجراءات التصحيحية"><textarea className="input" value={String(form.closure_notes ?? "")} onChange={(e) => set("closure_notes", e.target.value)} /></Field></div>
            {ops.can("incidents.view_restricted") && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!!form.restricted_access} onChange={(e) => set("restricted_access", e.target.checked)} /> مقيد الاطلاع</label>}
            <div className="flex gap-2 sm:col-span-2"><button className="btn-primary" onClick={() => save()}>حفظ</button>{x.investigation_status !== "closed" && <button className="btn-ghost" onClick={() => save({ investigation_status: "closed" })}>إغلاق الحادث</button>}</div>
          </div>
        )}
      </div>
      <Attachments entity="incident" id={x.id} />
      <Registry title="الإجراءات التصحيحية" table="corrective_actions" scope={{ source_type: "incident", source_id: x.id }}
        fields={CA_FIELDS.filter((f) => !["source_type", "course_id"].includes(f.key))} columns={CA_COLS.filter((c) => c.label !== "المصدر")}
        order={[{ col: "due_date", nullsFirst: false }]} defaults={{ status: "open" }} canCreate={canManage}
        canEdit={(r: Row) => canManage || r.owner_user_id === me} canDelete={(r: Row) => canManage && r.status === "open"} addLabel="إجراء تصحيحي" empty="لا توجد إجراءات تصحيحية" />
    </div>
  );
}
function I({ k, v }: { k: string; v: string | null | undefined }) {
  return <div><div className="text-xs text-muted">{k}</div><div className="whitespace-pre-wrap">{v || "—"}</div></div>;
}
