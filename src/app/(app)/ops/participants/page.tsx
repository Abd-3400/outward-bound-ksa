"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { sb } from "@/lib/supabase";
import { likeQ, range, useLoad, useOps } from "@/lib/ops/data";
import type { ParticipantProfile } from "@/lib/ops/types";
import { CONSENT, PRIVACY } from "@/lib/ops/labels";
import { PageHeader } from "@/components/ui";
import { Spinner } from "@/components/brand";
import { Crumbs, Empty, Pager, SearchBox } from "@/components/ops/ui";
import { ParticipantForm } from "@/components/ops/people";

type Row = ParticipantProfile & { participants: { count: number }[] };

export default function ParticipantsPage() {
  const ops = useOps();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [consent, setConsent] = useState("");
  const [status, setStatus] = useState("active");
  const [page, setPage] = useState(0);
  const [creating, setCreating] = useState(false);
  const list = useLoad<Row[]>(() => {
    let x = sb().from("participant_profiles").select("*, participants(count)", { count: "exact" });
    if (status) x = x.eq("status", status);
    if (consent) x = x.eq("consent_status", consent);
    if (q.trim()) x = x.or(`full_name.ilike.${likeQ(q)},phone.ilike.${likeQ(q)},participant_code.ilike.${likeQ(q)},organization.ilike.${likeQ(q)}`);
    return x.order("created_at", { ascending: false }).range(...range(page));
  }, [q, consent, status, page]);
  return (
    <div className="space-y-4">
      <Crumbs items={[{ label: "التشغيل", href: "/ops" }, { label: "المشاركون" }]} />
      <PageHeader title="المشاركون" subtitle="قاعدة المشاركين وتسجيلهم في الكورسات — البيانات الحساسة مقيدة بالصلاحية"
        actions={ops.can("participants.manage") && <button className="btn-primary btn-sm" onClick={() => setCreating(true)}><Plus className="h-4 w-4" /> مشارك</button>} />
      <div className="card grid gap-2 p-3 sm:grid-cols-3">
        <SearchBox value={q} onChange={(v) => { setQ(v); setPage(0); }} placeholder="الاسم، الجوال، الكود، الجهة" />
        <select className="input" value={consent} onChange={(e) => { setConsent(e.target.value); setPage(0); }} aria-label="الموافقة"><option value="">كل حالات الموافقة</option>{Object.entries(CONSENT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <select className="input" value={status} onChange={(e) => { setStatus(e.target.value); setPage(0); }} aria-label="الحالة"><option value="active">النشطون</option><option value="inactive">غير النشطين</option><option value="">الكل</option></select>
      </div>
      {list.loading && !list.data ? <Spinner /> : !list.data?.length ? <Empty title={q ? "لا نتائج" : "لا يوجد مشاركون بعد"} hint="أضف المشاركين هنا أو من تبويب المشاركين في الكورس." /> : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="bg-sand/60 text-xs text-ink/70"><tr><th className="p-3 text-start">المشارك</th><th className="p-3 text-start">الجهة</th><th className="p-3">الجوال</th><th className="p-3">الموافقة</th><th className="p-3">الخصوصية</th><th className="p-3">الكورسات</th></tr></thead>
            <tbody className="divide-y divide-sand">
              {list.data.map((p) => (
                <tr key={p.id} className="cursor-pointer hover:bg-sand-light/50" onClick={() => router.push(`/ops/participant?id=${p.id}`)}>
                  <td className="p-3"><Link href={`/ops/participant?id=${p.id}`} className="font-semibold hover:underline">{p.full_name}</Link><div className="text-[11px] text-muted" dir="ltr">{p.participant_code}</div></td>
                  <td className="p-3 text-xs">{p.organization ?? "—"}</td>
                  <td className="p-3 text-center text-xs" dir="ltr">{p.phone ?? "—"}</td>
                  <td className="p-3 text-center text-xs">{CONSENT[p.consent_status]}</td>
                  <td className="p-3 text-center text-xs">{PRIVACY[p.data_privacy_status]}</td>
                  <td className="p-3 text-center">{p.participants?.[0]?.count ?? 0}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pager page={page} count={list.count} onPage={setPage} />
        </div>
      )}
      {creating && <ParticipantForm value={{}} onClose={() => setCreating(false)} onSaved={(id) => router.push(`/ops/participant?id=${id}`)} />}
    </div>
  );
}
