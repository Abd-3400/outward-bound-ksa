"use client";
import { useState } from "react";
import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { useRouter } from "next/navigation";
import { sb } from "@/lib/supabase";
import { useLoad, useOps } from "@/lib/ops/data";
import { useToast } from "@/components/ui";
import { Spinner } from "@/components/brand";
import { fmtD } from "./ui";

type Item = { item: string; label: string; score: number | null; participants: number | null; leader: number | null };
type Card = {
  overall: number | null; items: Item[]; flags: { item: string; label: string; score: number }[];
  courses: { id: string; name: string; start_date: string; participants: number | null; reviews: number | null; score: number | null }[];
  comments: { course: string; at: string; text: string; source: "participant" | "leader" }[];
};

const tone = (s: number | null) => (s == null ? "text-muted" : s >= 4.5 ? "text-forest" : s >= 3.5 ? "text-navy" : "text-danger");
const bar = (s: number | null) => (s == null ? "bg-sand" : s >= 4.5 ? "bg-forest" : s >= 3.5 ? "bg-navy" : "bg-danger");

/** An instructor's ratings: participants after each course plus the course leader, item by item, with strengths, weaknesses and training needs. */
export function Scorecard({ instructorId, name, deptId }: { instructorId: string; name: string; deptId?: string | null }) {
  const ops = useOps();
  const toast = useToast();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const c = useLoad<Card>(() => sb().rpc("instructor_scorecard", { p_instructor: instructorId }), [instructorId]);
  if (c.error) return null; // no permission to view ratings
  if (!c.data) return <div className="card p-4"><Spinner /></div>;
  const d = c.data;
  const rated = d.items.filter((i) => i.score != null);
  const strengths = rated.filter((i) => (i.score ?? 0) >= 4.5).slice(0, 2);
  const weak = [...rated].reverse().filter((i) => (i.score ?? 5) < 4).slice(0, 2);
  // Too few answers to judge: under 10 participant responses and under 2 rated courses.
  const responses = d.courses.reduce((a, x) => a + (x.participants ?? 0), 0);
  const ratedCourses = d.courses.filter((x) => x.score != null).length;
  const measuring = rated.length > 0 && responses < 10 && ratedCourses < 2;
  const plan = async () => {
    setBusy(true);
    const ins = ops.departments.find((x) => x.code === "INSTR_Q") ?? ops.departments.find((x) => x.code === "INS");
    const { data, error } = await sb().from("development_initiatives").insert({
      title: `خطة تدريب: ${name}`, development_area: "INSTRUCTOR", priority: "high", status: "planned",
      department_id: deptId ?? ins?.id ?? null,
      problem_statement: d.flags.map((f) => `${f.label}: ${f.score} في آخر كورسين`).join("\n"),
      objective: `رفع ${d.flags.map((f) => f.label).join(" و")} إلى 4 أو أكثر خلال الكورسين القادمين`,
      success_metrics: "متوسط البند ≥ 4.0 في تقييمات المشاركين وقائد الكورس",
    }).select("id").single();
    setBusy(false);
    if (error) return toast(error.message, "err");
    toast("أُنشئت خطة التدريب ✓"); router.push(`/ops/initiative?id=${data.id}`);
  };
  return (
    <div className="card space-y-4 p-4">
      <div className="flex flex-wrap items-baseline gap-2">
        <h3 className="text-sm font-bold">تقييم الأداء</h3>
        <span className="text-xs text-muted">من استبيان المشاركين بعد كل كورس + تقييم قائد الكورس (بوزن متساوٍ)</span>
        <span className={`ms-auto text-2xl font-bold tabular-nums ${measuring ? "text-muted" : tone(d.overall)}`}>{d.overall ?? "—"}<span className="text-sm text-muted"> / 5</span></span>
      </div>
      {measuring && <p className="rounded-xl bg-sand-light/70 p-2 text-xs text-muted">قيد القياس: {responses} ردود من {ratedCourses} كورس. يُحكم على الأداء بعد 10 ردود أو كورسين مقيّمين، ولا تظهر نقاط الضعف ولا خطة التدريب قبل ذلك.</p>}
      {!rated.length ? <p className="text-sm text-muted">لا توجد تقييمات بعد. تظهر بعد أول كورس يعبّئ فيه المشاركون الاستبيان البعدي.</p> : (<>
        {!measuring && d.flags.length > 0 && (
          <div className="rounded-xl border border-danger/30 bg-danger/5 p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2 font-bold text-danger"><AlertTriangle className="h-4 w-4" /> احتياج تدريبي
              {ops.can("development.manage") && <button className="btn-primary btn-sm ms-auto" disabled={busy} onClick={plan}>إنشاء خطة تدريب</button>}</div>
            <p className="mt-1">{d.flags.map((f) => `${f.label} (${f.score})`).join("، ")} — أقل من 3.5 في آخر كورسين متتاليين.</p>
          </div>
        )}
        <div className="space-y-2">
          {d.items.map((i) => (
            <div key={i.item} className="grid grid-cols-[8rem_1fr_auto] items-center gap-2 text-sm">
              <span>{i.label}</span>
              <div className="h-2 rounded-full bg-sand-light"><div className={`h-2 rounded-full ${bar(i.score)}`} style={{ width: `${((i.score ?? 0) / 5) * 100}%` }} /></div>
              <span className={`w-28 text-end text-xs tabular-nums ${tone(i.score)}`}><b>{i.score ?? "—"}</b> <span className="text-muted">(مشاركون {i.participants ?? "—"} · قائد {i.leader ?? "—"})</span></span>
            </div>
          ))}
        </div>
        <div className="grid gap-3 text-sm sm:grid-cols-2">
          <div className="rounded-xl bg-forest/5 p-3"><div className="mb-1 text-xs font-bold text-forest">نقاط القوة</div>{strengths.length ? strengths.map((s) => s.label).join("، ") : "لا يوجد بند وصل 4.5 بعد"}</div>
          <div className="rounded-xl bg-desert/10 p-3"><div className="mb-1 text-xs font-bold text-desert">يحتاج تطوير</div>{measuring ? "قيد القياس" : weak.length ? weak.map((s) => `${s.label} (${s.score})`).join("، ") : "لا يوجد بند أقل من 4"}</div>
        </div>
      </>)}
      {d.courses.length > 0 && (
        <div>
          <div className="mb-1 text-xs font-bold text-muted">آخر الكورسات</div>
          <ul className="divide-y divide-sand text-sm">
            {d.courses.map((x) => (
              <li key={x.id} className="flex flex-wrap items-center gap-2 py-1.5">
                <Link href={`/ops/course?id=${x.id}&tab=report`} className="hover:underline">{x.name}</Link>
                <span className="text-xs text-muted">{fmtD(x.start_date)} · {x.participants ?? 0} مشارك · {x.reviews ? "قيّمه القائد" : "بلا تقييم قائد"}</span>
                <b className={`ms-auto tabular-nums ${tone(x.score)}`}>{x.score ?? "—"}</b>
              </li>
            ))}
          </ul>
        </div>
      )}
      {d.comments.length > 0 && (
        <div>
          <div className="mb-1 text-xs font-bold text-muted">ملاحظات</div>
          <ul className="space-y-1.5 text-sm">
            {d.comments.map((x, n) => (
              <li key={n} className="rounded-lg bg-sand-light/50 p-2"><span className="text-xs text-muted">{x.source === "leader" ? "قائد الكورس" : "مشارك"} · {x.course} · {fmtD(x.at)}</span><div>{x.text}</div></li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
