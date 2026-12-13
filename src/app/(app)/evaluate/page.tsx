"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Check, CopyCheck, Plus, RotateCcw, Save } from "lucide-react";
import { useCached, useQueryParam } from "@/lib/hooks";
import { sb } from "@/lib/supabase";
import { writeAll } from "@/lib/offline";
import type { Activity, Course, CriterionKey, DailyEvaluation, Participant, TeamDay } from "@/lib/types";
import { CRITERIA, LOW_RATING } from "@/lib/constants";
import { currentCourseDay } from "@/lib/format";
import { Badge, Modal, NoteInput, PageHeader, RatingPicker, savedMsg, useToast } from "@/components/ui";
import { EmptyState, Spinner } from "@/components/brand";
import { useAuth } from "@/lib/auth";

type Row = Record<CriterionKey, number> & { note: string };
const DEFAULT_ROW: Row = { teamwork: 3, leadership: 3, communication: 3, responsibility: 3, resilience: 3, note: "" };

export default function EvaluatePage() {
  const courseId = useQueryParam("course");
  const team = Number(useQueryParam("team") || 1);
  const dayParam = useQueryParam("day");
  const toast = useToast();
  const { profile } = useAuth();

  const course = useCached<Course>(courseId ? "course:" + courseId : null, () => sb().from("courses").select("*").eq("id", courseId!).single());
  const parts = useCached<Participant[]>(courseId ? "parts:" + courseId : null, () => sb().from("participants").select("*").eq("course_id", courseId!).order("team").order("full_name"));
  const evals = useCached<DailyEvaluation[]>(courseId ? "evals:" + courseId : null, () => sb().from("daily_evaluations").select("*").eq("course_id", courseId!), {
    table: "daily_evaluations", pk: ["participant_id", "day"], filter: (r) => r.course_id === courseId,
  });
  const teamDays = useCached<TeamDay[]>(courseId ? "team_days:" + courseId : null, () => sb().from("team_days").select("*").eq("course_id", courseId!), {
    table: "team_days", pk: ["course_id", "team", "day"], filter: (r) => r.course_id === courseId,
  });
  const plan = useCached<{ day: number; activity_id: string }[]>(courseId ? "plan:" + courseId : null, () => sb().from("course_day_activities").select("day,activity_id").eq("course_id", courseId!));
  const acts = useCached<Activity[]>("activities", () => sb().from("activities").select("*").eq("active", true).order("sort_order"));

  const [day, setDay] = useState<number>(1);
  const [rows, setRows] = useState<Record<string, Row>>({});
  const [selActs, setSelActs] = useState<string[]>([]);
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [addAct, setAddAct] = useState(false);
  const initKey = useRef("");

  const c = course.data;
  const members = useMemo(() => (parts.data ?? []).filter((p) => p.team === team), [parts.data, team]);
  const draftKey = `obksa-draft:${courseId}:${team}:${day}`;

  // choose the starting day: ?day= → first unfinished due day → today
  useEffect(() => {
    if (!c || !teamDays.data) return;
    if (dayParam) return setDay(Math.min(c.days, Math.max(1, Number(dayParam))));
    const done = teamDays.data.filter((t) => t.team === team && t.completed).map((t) => t.day);
    const today = currentCourseDay(c.start_date, c.days) ?? (new Date(c.start_date) > new Date() ? 1 : c.days);
    const firstOpen = Array.from({ length: today }, (_, i) => i + 1).find((d) => !done.includes(d));
    setDay(firstOpen ?? today);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c?.id, !!teamDays.data, dayParam, team]);

  // build the form for the selected day
  useEffect(() => {
    if (!c || !evals.data || !teamDays.data || !plan.data || !members.length) return;
    const key = `${c.id}:${team}:${day}`;
    if (initKey.current === key) return;
    initKey.current = key;
    const draft = localStorage.getItem(draftKey);
    if (draft) {
      const d = JSON.parse(draft) as { rows: Record<string, Row>; acts: string[] };
      setRows(d.rows);
      setSelActs(d.acts);
      setDirty(true);
      return;
    }
    const next: Record<string, Row> = {};
    for (const m of members) {
      const e = evals.data.find((x) => x.participant_id === m.id && x.day === day);
      next[m.id] = e ? { teamwork: e.teamwork, leadership: e.leadership, communication: e.communication, responsibility: e.responsibility, resilience: e.resilience, note: e.note ?? "" } : { ...DEFAULT_ROW };
    }
    setRows(next);
    const td = teamDays.data.find((t) => t.team === team && t.day === day);
    setSelActs(td ? td.activity_ids : plan.data.filter((p) => p.day === day).map((p) => p.activity_id));
    setDirty(false);
  }, [c, evals.data, teamDays.data, plan.data, members, day, team, draftKey]);

  // keep an unsaved draft on the device
  useEffect(() => {
    if (dirty) localStorage.setItem(draftKey, JSON.stringify({ rows, acts: selActs }));
  }, [rows, selActs, dirty, draftKey]);

  if (!courseId) return null;
  if (course.error) return <EmptyState title="تعذّر فتح الدورة" hint={course.error} />;
  if (!c || !parts.data || !evals.data) return <Spinner />;
  if (profile && profile.role !== "admin" && c.trainer_id !== profile.id) return <EmptyState title="هذه الدورة ليست مسندة إليك" />;
  if (!members.length) return <EmptyState title="لا يوجد مشاركون في هذا الفريق" />;

  const doneDays = (teamDays.data ?? []).filter((t) => t.team === team && t.completed).map((t) => t.day);
  const today = currentCourseDay(c.start_date, c.days);
  const setR = (pid: string, patch: Partial<Row>) => {
    setRows((r) => ({ ...r, [pid]: { ...(r[pid] ?? DEFAULT_ROW), ...patch } }));
    setDirty(true);
  };
  const switchDay = (d: number) => {
    if (d === day) return;
    initKey.current = "";
    setDay(d);
  };
  const copyYesterday = () => {
    const prev = evals.data!.filter((e) => e.day === day - 1);
    if (!prev.length) return toast("لا توجد تقييمات محفوظة لليوم السابق", "warn");
    setRows((r) => {
      const n = { ...r };
      for (const m of members) {
        const e = prev.find((x) => x.participant_id === m.id);
        if (e) n[m.id] = { teamwork: e.teamwork, leadership: e.leadership, communication: e.communication, responsibility: e.responsibility, resilience: e.resilience, note: n[m.id]?.note ?? "" };
      }
      return n;
    });
    setDirty(true);
    toast("تم نسخ تقييمات الأمس — عدّل المختلف فقط");
  };
  const resetAll = () => {
    setRows(Object.fromEntries(members.map((m) => [m.id, { ...DEFAULT_ROW, note: rows[m.id]?.note ?? "" }])));
    setDirty(true);
  };

  const lows = members.filter((m) => rows[m.id] && CRITERIA.some((k) => rows[m.id][k.key] <= LOW_RATING));

  async function save() {
    setBusy(true);
    const now = new Date().toISOString();
    try {
      const res = await writeAll([
        {
          kind: "upsert",
          table: "daily_evaluations",
          onConflict: "participant_id,day",
          values: members.map((m) => ({ participant_id: m.id, course_id: c!.id, day, ...rows[m.id], note: rows[m.id].note || null, updated_at: now })),
        },
        {
          kind: "upsert",
          table: "team_days",
          onConflict: "course_id,team,day",
          values: { course_id: c!.id, team, day, activity_ids: selActs, completed: true, completed_at: now },
        },
      ]);
      localStorage.removeItem(draftKey);
      setDirty(false);
      toast(savedMsg(res, `تم حفظ اليوم ${day}`));
      if (lows.length) toast(`تذكير: ${lows.length} مشارك يحتاج متابعة`, "warn");
      await Promise.all([evals.reload(), teamDays.reload()]);
      initKey.current = "";
      const nextOpen = Array.from({ length: today ?? c!.days }, (_, i) => i + 1).find((d) => d !== day && !doneDays.includes(d));
      if (nextOpen) setDay(nextOpen);
      else initKey.current = "";
    } catch (e) {
      toast((e as Error).message, "err");
    } finally {
      setBusy(false);
    }
  }

  const actName = (id: string) => acts.data?.find((a) => a.id === id)?.name_ar ?? "نشاط";
  const planned = (plan.data ?? []).filter((p) => p.day === day).map((p) => p.activity_id);
  const allActs = Array.from(new Set([...planned, ...selActs]));

  return (
    <div className="pb-28">
      <PageHeader title={`تقييم الفريق ${team}`} subtitle={c.name} back={`/course?id=${c.id}`} />

      {/* Day tabs with progress */}
      <div className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1">
        {Array.from({ length: c.days }, (_, i) => i + 1).map((d) => {
          const done = doneDays.includes(d);
          const active = d === day;
          return (
            <button key={d} onClick={() => switchDay(d)}
              className={`flex min-w-[84px] flex-col items-center rounded-2xl px-3 py-2 text-sm font-bold transition ${active ? "bg-navy text-white shadow-card" : "bg-white text-ink"}`}>
              <span>اليوم {d}</span>
              <span className={`mt-0.5 flex items-center gap-1 text-[11px] font-semibold ${active ? "text-sand" : done ? "text-forest" : d === today ? "text-desert" : "text-muted"}`}>
                {done ? <><Check className="h-3 w-3" /> مكتمل</> : d === today ? "اليوم" : "معلّق"}
              </span>
            </button>
          );
        })}
      </div>

      {/* Activities */}
      <div className="card mb-3 p-4">
        <div className="mb-2 flex items-center justify-between">
          <h2 className="font-bold text-navy">أنشطة اليوم {day}</h2>
          <button className="text-sm font-semibold text-desert" onClick={() => setAddAct(true)}><Plus className="inline h-4 w-4" /> إضافة</button>
        </div>
        <div className="flex flex-wrap gap-2">
          {allActs.map((a) => {
            const on = selActs.includes(a);
            return (
              <button key={a} onClick={() => { setSelActs((s) => (on ? s.filter((x) => x !== a) : [...s, a])); setDirty(true); }}
                className={`chip ${on ? "bg-forest text-white" : "bg-sand-light text-ink/60 line-through"}`}>
                {on && <Check className="h-4 w-4" />}{actName(a)}
              </button>
            );
          })}
          {!allActs.length && <span className="text-sm text-muted">لا توجد أنشطة مخططة — أضف ما نفّذه الفريق.</span>}
        </div>
      </div>

      {/* Quick tools */}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <button className="btn-ghost btn-sm" onClick={copyYesterday} disabled={day === 1}><CopyCheck className="h-4 w-4" /> نسخ تقييمات الأمس</button>
        <button className="btn-ghost btn-sm" onClick={resetAll}><RotateCcw className="h-4 w-4" /> الكل 3</button>
        {dirty && <Badge tone="warn">مسودة محفوظة على الجهاز</Badge>}
      </div>
      <p className="mb-3 text-xs text-muted">كل التقييمات تبدأ من 3 — غيّر فقط المتميّز أو من يحتاج دعمًا.</p>

      {lows.length > 0 && (
        <div className="mb-3 flex items-start gap-2 rounded-2xl bg-danger/10 p-3 text-sm text-danger">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
          <div><b>يحتاج متابعة منك:</b> {lows.map((m) => m.full_name).join("، ")}<div className="text-xs opacity-80">هذا التنبيه للمدرب فقط ولا يظهر للمشارك.</div></div>
        </div>
      )}

      <div className="grid gap-3 lg:grid-cols-2">
        {members.map((m) => {
          const r = rows[m.id] ?? DEFAULT_ROW;
          const low = CRITERIA.some((k) => r[k.key] <= LOW_RATING);
          const star = CRITERIA.some((k) => r[k.key] === 5);
          return (
            <div key={m.id} className={`card border p-4 ${low ? "border-danger/40 bg-danger/[0.04]" : star ? "border-forest/40 bg-forest/[0.04]" : "border-transparent"}`}>
              <div className="mb-2 flex items-center justify-between">
                <span className="font-bold">{m.full_name}</span>
                {low && <Badge tone="danger">متابعة</Badge>}
              </div>
              <div className="space-y-2">
                {CRITERIA.map((k) => (
                  <div key={k.key} className="flex items-center justify-between gap-2">
                    <span className="text-sm text-ink/80">{k.label}</span>
                    <RatingPicker compact value={r[k.key]} onChange={(v) => setR(m.id, { [k.key]: v } as Partial<Row>)} />
                  </div>
                ))}
              </div>
              <div className="mt-3">
                <NoteInput value={r.note} onChange={(v) => setR(m.id, { note: v })} />
              </div>
            </div>
          );
        })}
      </div>

      <div className="fixed inset-x-0 bottom-16 z-30 border-t border-sand bg-white/95 p-3 backdrop-blur md:bottom-0">
        <div className="mx-auto max-w-6xl">
          <button className="btn-secondary w-full text-lg" onClick={save} disabled={busy}>
            <Save className="h-5 w-5" /> حفظ تقييم اليوم {day}
          </button>
        </div>
      </div>

      <Modal open={addAct} onClose={() => setAddAct(false)} title="إضافة نشاط">
        <div className="flex flex-wrap gap-2">
          {(acts.data ?? []).filter((a) => !allActs.includes(a.id)).map((a) => (
            <button key={a.id} className="chip bg-sand-light" onClick={() => { setSelActs((s) => [...s, a.id]); setDirty(true); setAddAct(false); }}>
              <Plus className="h-4 w-4" />{a.name_ar}
            </button>
          ))}
        </div>
      </Modal>
    </div>
  );
}
