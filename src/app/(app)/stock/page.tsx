"use client";
import Link from "next/link";
import { useState } from "react";
import { AlertTriangle, Search, Settings2 } from "lucide-react";
import { RoleGate } from "@/components/AppShell";
import { useCached } from "@/lib/hooks";
import { sb } from "@/lib/supabase";
import type { Item, ItemCategory } from "@/lib/types";
import { CATEGORY_LABELS } from "@/lib/constants";
import { Badge, PageHeader, Stat } from "@/components/ui";
import { Spinner } from "@/components/brand";

export default function StockPage() {
  return <RoleGate roles={["admin", "warehouse"]}><Stock /></RoleGate>;
}

function Stock() {
  const stock = useCached<Item[]>("stock", () => sb().from("stock_overview").select("*").eq("active", true).order("sort_order"));
  const [q, setQ] = useState("");
  const [cat, setCat] = useState<ItemCategory | "all" | "low">("all");
  if (!stock.data) return <Spinner />;
  const avail = (i: Item) => i.total_stock - (i.category === "consumable" ? 0 : i.out_qty ?? 0);
  const isLow = (i: Item) => avail(i) <= i.low_stock_threshold;
  let list = stock.data.filter((i) => !q || i.name_ar.includes(q) || (i.name_en ?? "").toLowerCase().includes(q.toLowerCase()));
  if (cat === "low") list = list.filter(isLow);
  else if (cat !== "all") list = list.filter((i) => i.category === cat);
  const totalOut = stock.data.reduce((a, i) => a + (i.category !== "consumable" ? i.out_qty ?? 0 : 0), 0);

  return (
    <div>
      <PageHeader title="المخزون" subtitle="الإجمالي · المتاح · في المخيمات"
        actions={<Link href="/admin/items" className="btn-ghost btn-sm"><Settings2 className="h-4 w-4" /> الأصناف</Link>} />
      <div className="mb-4 grid grid-cols-3 gap-3">
        <Stat label="أصناف" value={stock.data.length} />
        <Stat label="قطع في المخيمات" value={totalOut} tone="desert" />
        <Stat label="منخفضة" value={stock.data.filter(isLow).length} tone="danger" />
      </div>
      <div className="mb-3 flex items-center gap-2 rounded-2xl bg-white px-3 shadow-card">
        <Search className="h-5 w-5 text-muted" />
        <input className="w-full bg-transparent py-3 outline-none" placeholder="ابحث عن صنف..." value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      <div className="mb-4 flex gap-2 overflow-x-auto">
        {(["all", "individual", "group", "consumable", "low"] as const).map((c) => (
          <button key={c} onClick={() => setCat(c)} className={`chip whitespace-nowrap ${cat === c ? "bg-navy text-white" : "bg-white"}`}>
            {c === "all" ? "الكل" : c === "low" ? "⚠️ منخفض" : CATEGORY_LABELS[c]}
          </button>
        ))}
      </div>
      <div className="card overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-sand/60 text-xs text-ink/70">
            <tr><th className="p-3 text-start">الصنف</th><th className="p-3">الإجمالي</th><th className="p-3">في المخيمات</th><th className="p-3">المتاح</th></tr>
          </thead>
          <tbody className="divide-y divide-sand">
            {list.map((i) => (
              <tr key={i.id} className={isLow(i) ? "bg-danger/5" : ""}>
                <td className="p-3">
                  <div className="font-semibold">{i.name_ar}</div>
                  <div className="text-[11px] text-muted">{CATEGORY_LABELS[i.category]}{i.name_en ? ` · ${i.name_en}` : ""}</div>
                </td>
                <td className="p-3 text-center">{i.total_stock}</td>
                <td className="p-3 text-center">{i.category === "consumable" ? "—" : i.out_qty ?? 0}</td>
                <td className="p-3 text-center">
                  {isLow(i) ? <Badge tone="danger"><AlertTriangle className="h-3 w-3" />{avail(i)}</Badge> : <b>{avail(i)}</b>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
