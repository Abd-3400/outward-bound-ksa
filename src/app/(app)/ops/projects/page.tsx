"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { sb } from "@/lib/supabase";
import { useQueryParam } from "@/lib/hooks";
import { likeQ, range, useLoad, useOps } from "@/lib/ops/data";
import type { Priority, ProjectStatus, ProjectV } from "@/lib/ops/types";
import { PRIORITY, PROJECT_STATUS, RISK } from "@/lib/ops/labels";
import { PageHeader } from "@/components/ui";
import { Spinner } from "@/components/brand";
import { Crumbs, Empty, Pager, Pill, Progress, SearchBox, fmtD } from "@/components/ops/ui";
import { ProjectForm } from "@/components/ops/forms";

export default function ProjectsPage() {
  const ops = useOps();
  const router = useRouter();
  const client = useQueryParam("client");
  const st = useQueryParam("status");
  const [q, setQ] = useState("");
  const [status, setStatus] = useState(st ?? "");
  const [priority, setPriority] = useState("");
  const [page, setPage] = useState(0);
  const [sort, setSort] = useState("created_at");
  const [creating, setCreating] = useState(false);
  const list = useLoad<ProjectV[]>(() => {
    let x = sb().from("projects_v").select("*", { count: "exact" });
    if (client) x = x.eq("client_id", client);
    if (status === "open") x = x.not("status", "in", "(completed,cancelled)");
    else if (status) x = x.eq("status", status);
    if (priority) x = x.eq("priority", priority);
    if (q.trim()) x = x.or(`project_name.ilike.${likeQ(q)},project_code.ilike.${likeQ(q)},client_name.ilike.${likeQ(q)}`);
    return x.order(sort, { ascending: sort !== "created_at", nullsFirst: false }).range(...range(page));
  }, [q, status, priority, page, sort, client]);
  return (
    <div className="space-y-4">
      <Crumbs items={[{ label: "التشغيل", href: "/ops" }, { label: "المشاريع" }]} />
      <PageHeader title="المشاريع" subtitle="مشاريع العملاء من الاستلام حتى الإغلاق"
        actions={ops.can("projects.create") && <button className="btn-primary btn-sm" onClick={() => setCreating(true)}><Plus className="h-4 w-4" /> مشروع</button>} />
      <div className="card grid gap-2 p-3 sm:grid-cols-4">
        <SearchBox value={q} onChange={(v) => { setQ(v); setPage(0); }} placeholder="بحث بالاسم أو الكود أو العميل" />
        <select className="input" value={status} onChange={(e) => { setStatus(e.target.value); setPage(0); }} aria-label="الحالة">
          <option value="">كل الحالات</option><option value="open">المفتوحة</option>
          {(Object.keys(PROJECT_STATUS) as ProjectStatus[]).map((k) => <option key={k} value={k}>{PROJECT_STATUS[k].label}</option>)}
        </select>
        <select className="input" value={priority} onChange={(e) => { setPriority(e.target.value); setPage(0); }} aria-label="الأولوية">
          <option value="">كل الأولويات</option>{(Object.keys(PRIORITY) as Priority[]).map((k) => <option key={k} value={k}>{PRIORITY[k].label}</option>)}
        </select>
        <select className="input" value={sort} onChange={(e) => setSort(e.target.value)} aria-label="الترتيب">
          <option value="created_at">الأحدث</option><option value="start_date">تاريخ البداية</option><option value="end_date">تاريخ النهاية</option><option value="project_code">الكود</option>
        </select>
      </div>
      {client && <p className="text-xs text-muted">مفلترة حسب العميل · <Link className="underline" href="/ops/projects">إزالة الفلتر</Link></p>}
      {list.loading && !list.data ? <Spinner /> : !list.data?.length ? (
        <Empty title={q || status ? "لا نتائج" : "لا توجد مشاريع بعد"} hint="أنشئ مشروعًا، ثم أضف برامجه وكورساته." />
      ) : (
        <div className="card overflow-x-auto">
          <table className="w-full min-w-[860px] text-sm">
            <thead className="bg-sand/60 text-xs text-ink/70"><tr><th className="p-3 text-start">المشروع</th><th className="p-3 text-start">العميل</th><th className="p-3">الحالة</th><th className="p-3">الأولوية</th><th className="p-3">المخاطر</th><th className="w-36 p-3">التقدم</th><th className="p-3">المهام</th><th className="p-3">المدة</th></tr></thead>
            <tbody className="divide-y divide-sand">
              {list.data.map((p) => (
                <tr key={p.id} className="cursor-pointer hover:bg-sand-light/50" onClick={() => router.push(`/ops/project?id=${p.id}`)}>
                  <td className="p-3"><Link href={`/ops/project?id=${p.id}`} className="font-semibold hover:underline">{p.project_name}</Link><div className="text-[11px] text-muted"><span dir="ltr">{p.project_code}</span> · {p.programs_count} برنامج · {p.courses_count} كورس</div></td>
                  <td className="p-3 text-xs">{p.client_name ?? "—"}</td>
                  <td className="p-3 text-center"><Pill map={PROJECT_STATUS} value={p.status} /></td>
                  <td className="p-3 text-center"><Pill map={PRIORITY} value={p.priority} /></td>
                  <td className="p-3 text-center"><Pill map={RISK} value={p.risk_level} /></td>
                  <td className="p-3"><Progress value={p.progress} /></td>
                  <td className="p-3 text-center text-xs">{p.open_tasks} مفتوحة{p.overdue_tasks > 0 && <div className="font-bold text-danger">{p.overdue_tasks} متأخرة</div>}</td>
                  <td className="p-3 text-center text-xs">{fmtD(p.start_date)}<div className="text-muted">{fmtD(p.end_date)}</div></td>
                </tr>
              ))}
            </tbody>
          </table>
          <Pager page={page} count={list.count} onPage={setPage} />
        </div>
      )}
      {creating && <ProjectForm value={{ client_id: client }} onClose={() => setCreating(false)} onSaved={(id) => router.push(`/ops/project?id=${id}`)} />}
    </div>
  );
}
