"use client";
import { useEffect, useRef, useState } from "react";
import { Check, Star } from "lucide-react";
import { useCached, useQueryParam } from "@/lib/hooks";
import { sb } from "@/lib/supabase";
import { write } from "@/lib/offline";
import type { Course, FirstImpression, Participant } from "@/lib/types";
import { RATING_LABELS } from "@/lib/constants";
import { NoteInput, PageHeader, useToast } from "@/components/ui";
import { EmptyState, Spinner } from "@/components/brand";

export default function ImpressionsPage() {
  const courseId = useQueryParam("course");
  const toast = useToast();
  const course = useCached<Course>(courseId ? "course:" + courseId : null, () => sb().from("courses").select("*").eq("id", courseId!).single());
  const parts = useCached<Participant[]>(courseId ? "parts:" + courseId : null, () => sb().from("participants").select("*").eq("course_id", courseId!).order("team").order("full_name"));
  const fi = useCached<FirstImpression[]>(courseId ? "fi:" + courseId : null, () => sb().from("first_impressions").select("*").eq("course_id", courseId!), {
    table: "first_impressions", pk: ["participant_id"], filter: (r) => r.course_id === courseId,
  });
  const [local, setLocal] = useState<Record<string, { rating: number; note: string }>>({});
  const [savedIds, setSavedIds] = useState<Set<string>>(new Set());
  const timers = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  useEffect(() => {
    if (!fi.data) return;
    setLocal((cur) => {
      const n = { ...cur };
      for (const f of fi.data!) if (!n[f.participant_id]) n[f.participant_id] = { rating: f.rating, note: f.note ?? "" };
      return n;
    });
    setSavedIds(new Set(fi.data.map((f) => f.participant_id)));
  }, [fi.data]);

  if (!courseId) return null;
  if (!course.data || !parts.data) return course.error ? <EmptyState title="تعذّر فتح الدورة" hint={course.error} /> : <Spinner />;
  const c = course.data;

  const persist = (pid: string, v: { rating: number; note: string }, delay: number) => {
    clearTimeout(timers.current[pid]);
    timers.current[pid] = setTimeout(async () => {
      try {
        await write({ kind: "upsert", table: "first_impressions", onConflict: "participant_id", values: { participant_id: pid, course_id: c.id, rating: v.rating, note: v.note || null, updated_at: new Date().toISOString() } });
        setSavedIds((s) => new Set(s).add(pid));
      } catch (e) {
        toast((e as Error).message, "err");
      }
    }, delay);
  };
  const setRating = (pid: string, rating: number) => {
    const v = { rating, note: local[pid]?.note ?? "" };
    setLocal((l) => ({ ...l, [pid]: v }));
    persist(pid, v, 0);
  };
  const setNote = (pid: string, note: string) => {
    const v = { rating: local[pid]?.rating ?? 3, note };
    setLocal((l) => ({ ...l, [pid]: v }));
    persist(pid, v, 800);
  };

  const done = savedIds.size;
  const total = parts.data.length;

  return (
    <div>
      <PageHeader title="الانطباع الأول" subtitle={`${c.name} · في الباص`} back={`/course?id=${c.id}`} />
      <div className="card mb-4 p-4">
        <div className="mb-2 flex justify-between text-sm"><span>التقدم</span><b>{done}/{total}</b></div>
        <div className="h-2.5 rounded-full bg-sand-light"><div className="h-2.5 rounded-full bg-forest transition-all" style={{ width: `${total ? (done / total) * 100 : 0}%` }} /></div>
        <p className="mt-2 text-xs text-muted">اضغط على النجمة — يُحفظ تلقائيًا حتى بدون تغطية.</p>
      </div>
      {Array.from({ length: c.teams_count }, (_, i) => i + 1).map((t) => (
        <div key={t} className="mb-5">
          <h2 className="mb-2 text-sm font-bold text-desert">الفريق {t}</h2>
          <div className="grid gap-2 md:grid-cols-2">
            {parts.data!.filter((p) => p.team === t).map((p) => {
              const v = local[p.id];
              return (
                <div key={p.id} className="card p-4">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="font-semibold">{p.full_name}</span>
                    {savedIds.has(p.id) && <Check className="h-5 w-5 text-forest" />}
                  </div>
                  <div className="flex items-center gap-1" dir="ltr">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button key={n} onClick={() => setRating(p.id, n)} className="p-1 active:scale-90" aria-label={`${n}`}>
                        <Star className={`h-9 w-9 ${v && n <= v.rating ? "fill-desert text-desert" : "text-sand-dark"}`} />
                      </button>
                    ))}
                    <span className="ms-2 text-xs text-muted">{v ? RATING_LABELS[v.rating] : ""}</span>
                  </div>
                  {v && <div className="mt-2"><NoteInput value={v.note} onChange={(n) => setNote(p.id, n)} placeholder="ملاحظة قصيرة (اختياري)" /></div>}
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
