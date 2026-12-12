"use client";
import { useState } from "react";
import Link from "next/link";
import { useQueryParam } from "@/lib/hooks";
import { useOps } from "@/lib/ops/data";
import { useAuth } from "@/lib/auth";
import { ASSET_STATUS, LOG_CAT, LOG_STATUS, MAINT_STATUS, PERMIT, SUPPLIER_CAT } from "@/lib/ops/labels";
import { PageHeader } from "@/components/ui";
import { Tabs } from "@/components/ops/ui";
import { Registry, type Row } from "@/components/ops/Registry";
import { ASSET_COLS, ASSET_FIELDS, ITEM_COLS, ITEM_FIELDS, LOG_COLS, LOG_FIELDS, MAINT_COLS, MAINT_FIELDS, SITE_COLS, SITE_FIELDS, SUPPLIER_COLS, SUPPLIER_FIELDS, courseRef } from "@/components/ops/defs4";

type T = "requirements" | "sites" | "suppliers" | "assets" | "inventory" | "maintenance";

/** Logistics & assets: course requirements across all courses, sites, suppliers, assets, inventory and maintenance. */
export default function LogisticsPage() {
  const ops = useOps();
  const { profile } = useAuth();
  const wh = profile?.role === "warehouse" || profile?.role === "admin";
  const assets = ops.can("assets.manage") || wh;
  const [t, setT] = useState<T>((useQueryParam("tab") as T) || "requirements");
  const tabs: { key: T; label: string; show: boolean }[] = [
    { key: "requirements", label: "متطلبات الكورسات", show: ops.can("logistics.view") || ops.can("logistics.manage") },
    { key: "sites", label: "المواقع", show: true },
    { key: "suppliers", label: "الموردون", show: true },
    { key: "assets", label: "الأصول", show: ops.can("assets.view") || assets },
    { key: "inventory", label: "المخزون", show: ops.can("assets.view") || assets },
    { key: "maintenance", label: "الصيانة", show: ops.can("assets.view") || assets },
  ];
  const visible = tabs.filter((x) => x.show);
  const cur = visible.some((x) => x.key === t) ? t : visible[0].key;
  return (
    <div className="space-y-4">
      <PageHeader title="اللوجستيات والأصول" subtitle="متطلبات النقل والسكن والإعاشة لكل الكورسات، المواقع، الموردون، الأصول والمخزون والصيانة" />
      <Tabs value={cur} onChange={setT} tabs={visible} />
      {cur === "requirements" && <Registry table="logistics_requirements" fields={[{ key: "course_id", label: "الكورس", type: "ref", ref: courseRef, required: true, lockOnEdit: true }, ...LOG_FIELDS]}
        columns={[{ label: "الكورس", render: (r, x) => <Link className="text-xs text-navy hover:underline" href={`/ops/course?id=${r.course_id}`}>{x.ref("course_id", r.course_id)}</Link> }, ...LOG_COLS]}
        order={[{ col: "due_date", nullsFirst: false }]} statusKey="status" statusMap={LOG_STATUS} extraFilter={{ key: "category", label: "الفئة", options: LOG_CAT }} search={["description"]}
        defaults={{ status: "pending", category: "transportation" }} canCreate={ops.can("logistics.manage")} canEdit={(r: Row) => ops.can("logistics.manage") || r.responsible_user_id === profile?.id}
        canDelete={ops.can("logistics.manage")} addLabel="متطلب" empty="لا توجد متطلبات لوجستية" />}
      {cur === "sites" && <Registry table="sites" fields={SITE_FIELDS} columns={SITE_COLS} softDelete order={[{ col: "name" }]} search={["name", "site_code", "address"]}
        extraFilter={{ key: "permits_status", label: "التصاريح", options: PERMIT }} defaults={{ type: "outdoor", permits_status: "not_required", status: "active" }}
        canCreate={ops.can("sites.manage")} canEdit={ops.can("sites.manage")} canDelete={ops.can("sites.manage")} addLabel="موقع" empty="لا توجد مواقع" />}
      {cur === "suppliers" && <Registry table="suppliers" fields={SUPPLIER_FIELDS} columns={SUPPLIER_COLS} softDelete order={[{ col: "name" }]} search={["name", "supplier_code", "contact_name"]}
        extraFilter={{ key: "category", label: "الفئة", options: SUPPLIER_CAT }} defaults={{ category: "transport", status: "active" }}
        canCreate={ops.can("suppliers.manage")} canEdit={ops.can("suppliers.manage")} canDelete={ops.can("suppliers.manage")} addLabel="مورد" empty="لا يوجد موردون" />}
      {cur === "assets" && <Registry savedViews table="assets" view="assets_v" fields={ASSET_FIELDS} columns={ASSET_COLS} softDelete order={[{ col: "asset_code" }]} search={["asset_name", "asset_code", "serial_number"]}
        statusKey="status" statusMap={ASSET_STATUS} defaults={{ category: "other", condition: "good", status: "available" }}
        canCreate={assets} canEdit={assets} canDelete={assets} addLabel="أصل" empty="لا توجد أصول مسجلة" emptyHint="سجّل المعدات ذات الرقم التسلسلي (حبال، خيام، أجهزة…) لتتبع حجزها وصيانتها." />}
      {cur === "inventory" && <Registry table="items" fields={ITEM_FIELDS} columns={ITEM_COLS} order={[{ col: "sort_order" }, { col: "name_ar" }]} search={["name_ar", "item_code"]}
        defaults={{ category: "individual", unit: "قطعة", total_stock: 0, low_stock_threshold: 5, active: true }}
        canCreate={assets} canEdit={assets} addLabel="صنف" empty="لا توجد أصناف" emptyHint="هذا هو كتالوج المعدات نفسه المستخدم في طلبات العهدة الميدانية." />}
      {cur === "maintenance" && <Registry table="maintenance_records" fields={MAINT_FIELDS} columns={MAINT_COLS} order={[{ col: "scheduled_date", nullsFirst: false }]}
        statusKey="status" statusMap={MAINT_STATUS} defaults={{ maintenance_type: "preventive", status: "scheduled" }}
        canCreate={assets} canEdit={assets} canDelete={(r: Row) => assets && r.status === "scheduled"} addLabel="صيانة" empty="لا توجد سجلات صيانة" />}
    </div>
  );
}
