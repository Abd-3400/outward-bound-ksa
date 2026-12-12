"use client";
import Link from "next/link";
import { sb } from "@/lib/supabase";
import { useQueryParam } from "@/lib/hooks";
import { likeQ, useLoad, useOps } from "@/lib/ops/data";
import type { TaskStatus } from "@/lib/ops/types";
import { TASK_STATUS } from "@/lib/ops/labels";
import { PageHeader } from "@/components/ui";
import { Spinner } from "@/components/brand";
import { Crumbs, Empty, Pill } from "@/components/ops/ui";

type Hit = { href: string; code: string; title: string; sub?: string; status?: TaskStatus };

/** Global search across clients, projects, programs, courses and tasks — only what the user may see (RLS). */
export default function SearchPage() {
  const q = useQueryParam("q") ?? "";
  const ops = useOps();
  const r = useLoad<Record<string, Hit[]>>(async (): Promise<{ data: Record<string, Hit[]>; error: null }> => {
    if (q.trim().length < 2) return { data: {}, error: null };
    const l = likeQ(q);
    const [cl, pr, pg, co, ta] = await Promise.all([
      ops.can("clients.view") ? sb().from("clients").select("id,client_code,name").is("deleted_at", null).or(`name.ilike.${l},client_code.ilike.${l}`).limit(10) : Promise.resolve({ data: [] }),
      sb().from("projects").select("id,project_code,project_name,status").is("deleted_at", null).or(`project_name.ilike.${l},project_code.ilike.${l},contract_reference.ilike.${l}`).limit(15),
      sb().from("programs").select("id,program_code,name").is("deleted_at", null).or(`name.ilike.${l},program_code.ilike.${l}`).limit(10),
      sb().from("courses").select("id,course_code,name,cohort_name").is("deleted_at", null).not("project_id", "is", null).or(`name.ilike.${l},course_code.ilike.${l},cohort_name.ilike.${l}`).limit(15),
      sb().from("tasks_v").select("id,task_code,title,status,project_code,course_code").or(`title.ilike.${l},task_code.ilike.${l}`).limit(25),
    ]);
    type R = Record<string, string>;
    return { error: null, data: {
      "العملاء": ((cl.data ?? []) as R[]).map((x) => ({ href: `/ops/projects?client=${x.id}`, code: x.client_code, title: x.name })),
      "المشاريع": ((pr.data ?? []) as R[]).map((x) => ({ href: `/ops/project?id=${x.id}`, code: x.project_code, title: x.project_name })),
      "البرامج": ((pg.data ?? []) as R[]).map((x) => ({ href: `/ops/program?id=${x.id}`, code: x.program_code, title: x.name })),
      "الكورسات": ((co.data ?? []) as R[]).map((x) => ({ href: `/ops/course?id=${x.id}`, code: x.course_code, title: x.name, sub: x.cohort_name ? `دفعة ${x.cohort_name}` : undefined })),
      "المهام": ((ta.data ?? []) as R[]).map((x) => ({ href: `/ops/task?id=${x.id}`, code: x.task_code, title: x.title, sub: [x.project_code, x.course_code].filter(Boolean).join(" · "), status: x.status as TaskStatus })),
    } };
  }, [q]);
  const total = Object.values(r.data ?? {}).reduce((a, x) => a + x.length, 0);
  return (
    <div className="space-y-4">
      <Crumbs items={[{ label: "التشغيل", href: "/ops" }, { label: "بحث" }]} />
      <PageHeader title={`نتائج البحث: ${q}`} subtitle="يظهر فقط ما تملك صلاحية عرضه" />
      {q.trim().length < 2 ? <Empty title="اكتب حرفين على الأقل" /> : !r.data ? <Spinner /> : !total ? <Empty title="لا نتائج" hint="جرّب الكود (مثل P-0001 أو T-000123) أو جزءًا من الاسم." /> : (
        Object.entries(r.data).filter(([, v]) => v.length).map(([k, v]) => (
          <div key={k} className="card p-4">
            <h3 className="mb-2 text-sm font-bold">{k} <span className="text-muted">({v.length})</span></h3>
            <ul className="divide-y divide-sand text-sm">
              {v.map((h) => (
                <li key={h.href}><Link href={h.href} className="flex flex-wrap items-center gap-2 py-2 hover:bg-sand-light/50">
                  <span className="text-xs text-muted" dir="ltr">{h.code}</span><b>{h.title}</b>{h.sub && <span className="text-xs text-muted">{h.sub}</span>}
                  {h.status && <span className="ms-auto"><Pill map={TASK_STATUS} value={h.status} /></span>}
                </Link></li>
              ))}
            </ul>
          </div>
        ))
      )}
    </div>
  );
}
