"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { sb } from "@/lib/supabase";
import { likeQ, range, useLoad, useOps } from "@/lib/ops/data";
import type { Instructor } from "@/lib/ops/types";
import { AVAILABILITY, todayRiyadh } from "@/lib/ops/labels";
import { PageHeader } from "@/components/ui";
import { Spinner } from "@/components/brand";
import { Crumbs, Empty, Pager, Pill, SearchBox, fmtD } from "@/components/ops/ui";
import { InstructorForm } from "@/components/ops/people";

export default function InstructorsPage() {
  const ops = useOps();
  const router = useRouter();
  const [q, setQ] = useState("");
  const [avail, setAvail] = useState("");
  const [kind, setKind] = useState("");
  const [status, setStatus] = useState("active");
  const [page, setPage] = useState(0);
  const [creating, setCreating] = useState(false);
  const today = todayRiyadh();
  const list = useLoad<Instructor[]>(() => {
    let x = sb().from("instructors").select("*", { count: "exact" });
    if (status) x = x.eq("status", status);
    if (avail) x = x.eq("availability_status", avail);
    if (kind) x = x.eq("employment_type", kind);
    if (q.trim()) x = x.or(`full_name.ilike.${likeQ(q)},instructor_code.ilike.${likeQ(q)},phone.ilike.${likeQ(q)},qualifications.ilike.${likeQ(q)}`);
    return x.order("full_name").range(...range(page));
  }, [q, avail, kind, status, page]);
  return (
    <div className="space-y-4">
      <Crumbs items={[{ label: "التشغيل", href: "/ops" }, { label: "المدربون" }]} />
      <PageHeader title="المدربون" subtitle="المؤهلات والتوفر والتكليفات"
        actions={ops.can("instructors.manage") && <button className="btn-primary btn-sm" onClick={() => setCreating(true)}><Plus className="h-4 w-4" /> مدرب</button>} />
      <div className="card grid gap-2 p-3 sm:grid-cols-4">
        <SearchBox value={q} onChange={(v) => { setQ(v); setPage(0); }} placeholder="الاسم، الكود، الجوال، المؤهل" />
        <select className="input" value={avail} onChange={(e) => { setAvail(e.target.value); setPage(0); }} aria-label="التوفر"><option value="">كل حالات التوفر</option>{(Object.keys(AVAILABILITY) as Instructor["availability_status"][]).map((k) => <option key={k} value={k}>{AVAILABILITY[k].label}</option>)}</select>
        <select className="input" value={kind} onChange={(e) => { setKind(e.target.value); setPage(0); }} aria-label="النوع"><option value="">الموظفون والمتعاونون</option><option value="staff">الموظفون الدائمون</option><option value="collaborator">المتعاونون</option></select>
        <select className="input" value={status} onChange={(e) => { setStatus(e.target.value); setPage(0); }} aria-label="الحالة"><option value="active">النشطون</option><option value="inactive">غير النشطين</option><option value="">الكل</option></select>
      </div>
      {list.loading && !list.data ? <Spinner /> : !list.data?.length ? <Empty title={q ? "لا نتائج" : "لا يوجد مدربون بعد"} hint="أضف المدربين لتكليفهم بالكورسات." /> : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[720px] text-sm">
            <thead className="bg-sand/60 text-xs text-ink/70"><tr><th className="p-3 text-start">المدرب</th><th className="p-3 text-start">الكفاءات</th><th className="p-3">التوفر</th><th className="p-3">الإسعافات الأولية</th></tr></thead>
            <tbody className="divide-y divide-sand">
              {list.data.map((i) => (
                <tr key={i.id} className="cursor-pointer hover:bg-sand-light/50" onClick={() => router.push(`/ops/instructor?id=${i.id}`)}>
                  <td className="p-3"><Link href={`/ops/instructor?id=${i.id}`} className="font-semibold hover:underline">{i.full_name}</Link>{i.employment_type === "collaborator" && <span className="ms-2 rounded-full bg-desert/15 px-2 text-[11px] font-bold text-desert">متعاون</span>}<div className="text-[11px] text-muted" dir="ltr">{i.instructor_code} · {i.phone ?? ""}</div></td>
                  <td className="p-3 text-xs">{i.competencies.join("، ") || "—"}</td>
                  <td className="p-3 text-center"><Pill map={AVAILABILITY} value={i.availability_status} /></td>
                  <td className={`p-3 text-center text-xs ${i.first_aid_expiry && i.first_aid_expiry < today ? "font-bold text-danger" : ""}`}>{i.first_aid_expiry ? fmtD(i.first_aid_expiry) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pager page={page} count={list.count} onPage={setPage} />
        </div>
      )}
      {creating && <InstructorForm value={{}} onClose={() => setCreating(false)} onSaved={(id) => router.push(`/ops/instructor?id=${id}`)} />}
    </div>
  );
}
