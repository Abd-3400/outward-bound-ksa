"use client";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ClipboardPaste, Plus, Save, Shuffle, Trash2 } from "lucide-react";
import { RoleGate } from "@/components/AppShell";
import { Field, Modal, PageHeader, Stepper, savedMsg, useToast } from "@/components/ui";
import { Spinner } from "@/components/brand";
import { useCached, useQueryParam } from "@/lib/hooks";
import { sb } from "@/lib/supabase";
import { writeAll, type NewOp } from "@/lib/offline";
import type { Activity, Course, Participant, Profile } from "@/lib/types";

type PRow = { id: string; full_name: string; phone: string; email: string; team: number; isNew?: boolean };

export default function CourseEditPage() {
  return (
    <RoleGate roles={["admin"]}>
      <Editor />
    </RoleGate>
  );
}

function Editor() {
  const id = useQueryParam("id");
  const router = useRouter();
  const toast = useToast();
  const people = useCached<Profile[]>("profiles", () => sb().from("profiles").select("*").eq("active", true).order("full_name"));
  const acts = useCached<Activity[]>("activities", () => sb().from("activities").select("*").eq("active", true).order("sort_order"));
  const [loaded, setLoaded] = useState(false);
  const [course, setCourse] = useState({ name: "", group_number: "", start_date: new Date().toISOString().slice(0, 10), days: 3, trainer_id: "", bus_supervisor_id: "", teams_count: 2, status: "active" as Course["status"] });
  const [rows, setRows] = useState<PRow[]>([]);
  const [originalIds, setOriginalIds] = useState<string[]>([]);
  const [plan, setPlan] = useState<Record<number, string[]>>({});
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (id === null) { setLoaded(true); return; }
    (async () => {
      const [{ data: c }, { data: ps }, { data: pl }] = await Promise.all([
        sb().from("courses").select("*").eq("id", id).single(),
        sb().from("participants").select("*").eq("course_id", id).order("team").order("full_name"),
        sb().from("course_day_activities").select("*").eq("course_id", id),
      ]);
      if (c) {
        const cc = c as Course;
        setCourse({ name: cc.name, group_number: cc.group_number ?? "", start_date: cc.start_date, days: cc.days, trainer_id: cc.trainer_id ?? "", bus_supervisor_id: cc.bus_supervisor_id ?? "", teams_count: cc.teams_count, status: cc.status });
      }
      const pr = ((ps ?? []) as Participant[]).map((p) => ({ id: p.id, full_name: p.full_name, phone: p.phone ?? "", email: p.email ?? "", team: p.team }));
      setRows(pr);
      setOriginalIds(pr.map((p) => p.id));
      const map: Record<number, string[]> = {};
      for (const r of (pl ?? []) as { day: number; activity_id: string }[]) (map[r.day] ||= []).push(r.activity_id);
      setPlan(map);
      setLoaded(true);
    })();
  }, [id]);

  const trainers = (people.data ?? []).filter((p) => p.role === "trainer" || p.role === "admin");
  const buses = (people.data ?? []).filter((p) => p.role === "bus_supervisor");
  const teamCounts = useMemo(() => {
    const m: Record<number, number> = {};
    rows.forEach((r) => (m[r.team] = (m[r.team] || 0) + 1));
    return m;
  }, [rows]);

  const addRow = () => {
    // put the new participant in the smallest team
    let team = 1;
    for (let t = 1; t <= course.teams_count; t++) if ((teamCounts[t] || 0) < (teamCounts[team] || 0)) team = t;
    setRows((r) => [...r, { id: crypto.randomUUID(), full_name: "", phone: "", email: "", team, isNew: true }]);
  };
  const update = (i: number, patch: Partial<PRow>) => setRows((r) => r.map((x, j) => (j === i ? { ...x, ...patch } : x)));

  const applyPaste = () => {
    const lines = pasteText.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const out: PRow[] = [];
    lines.forEach((line, idx) => {
      const parts = line.split(/\t|,|،|;|\|/).map((s) => s.trim()).filter((s) => s !== "");
      const name = parts.find((p) => !/[@\d]/.test(p)) ?? parts[0];
      const email = parts.find((p) => p.includes("@")) ?? "";
      const phone = parts.find((p) => /^[+\d][\d\s-]{6,}$/.test(p)) ?? "";
      const teamStr = parts.find((p) => /^\d{1,2}$/.test(p));
      const team = teamStr ? Math.min(course.teams_count, Math.max(1, parseInt(teamStr, 10))) : (idx % course.teams_count) + 1;
      if (name) out.push({ id: crypto.randomUUID(), full_name: name, phone, email, team, isNew: true });
    });
    setRows((r) => [...r, ...out]);
    setPasteOpen(false);
    setPasteText("");
    toast(`تمت إضافة ${out.length} مشارك`);
  };

  const distribute = () => setRows((r) => r.map((x, i) => ({ ...x, team: (i % course.teams_count) + 1 })));

  const togglePlan = (day: number, act: string) =>
    setPlan((p) => {
      const cur = p[day] ?? [];
      return { ...p, [day]: cur.includes(act) ? cur.filter((a) => a !== act) : [...cur, act] };
    });

  async function save() {
    if (!course.name.trim()) return toast("أدخل اسم الدورة", "warn");
    if (rows.some((r) => !r.full_name.trim())) return toast("بعض المشاركين بدون اسم", "warn");
    setBusy(true);
    const courseId = id ?? crypto.randomUUID();
    const ops: NewOp[] = [
      {
        kind: "upsert",
        table: "courses",
        values: { id: courseId, ...course, name: course.name.trim(), trainer_id: course.trainer_id || null, bus_supervisor_id: course.bus_supervisor_id || null },
      },
    ];
    const removed = originalIds.filter((o) => !rows.some((r) => r.id === o));
    for (const r of removed) ops.push({ kind: "delete", table: "participants", match: { id: r } });
    if (rows.length)
      ops.push({
        kind: "upsert",
        table: "participants",
        values: rows.map((r) => ({ id: r.id, course_id: courseId, full_name: r.full_name.trim(), phone: r.phone || null, email: r.email || null, team: Math.min(r.team, course.teams_count) })),
      });
    ops.push({ kind: "delete", table: "course_day_activities", match: { course_id: courseId } });
    const planRows = Object.entries(plan).flatMap(([d, list]) => (Number(d) <= course.days ? list.map((a) => ({ course_id: courseId, day: Number(d), activity_id: a })) : []));
    if (planRows.length) ops.push({ kind: "insert", table: "course_day_activities", values: planRows });
    try {
      const res = await writeAll(ops);
      toast(savedMsg(res, "تم حفظ الدورة"));
      router.push(`/course?id=${courseId}`);
    } catch (e) {
      toast((e as Error).message, "err");
    } finally {
      setBusy(false);
    }
  }

  if (!loaded) return <Spinner />;

  return (
    <div className="space-y-4 pb-24">
      <PageHeader title={id ? "تعديل الدورة" : "دورة جديدة"} back={id ? `/course?id=${id}` : "/courses"} />

      <div className="card grid gap-4 p-5 md:grid-cols-2">
        <Field label="اسم الدورة"><input className="input" value={course.name} onChange={(e) => setCourse({ ...course, name: e.target.value })} placeholder="مثال: رحلة قيادة الشباب — العُلا" /></Field>
        <Field label="رقم المجموعة"><input className="input" value={course.group_number} onChange={(e) => setCourse({ ...course, group_number: e.target.value })} /></Field>
        <Field label="تاريخ البداية"><input type="date" className="input" value={course.start_date} onChange={(e) => setCourse({ ...course, start_date: e.target.value })} /></Field>
        <Field label="عدد الأيام">
          <div className="flex gap-2">
            {[3, 4, 7].map((d) => (
              <button key={d} type="button" onClick={() => setCourse({ ...course, days: d })} className={`btn flex-1 ${course.days === d ? "bg-navy text-white" : "bg-sand-light text-ink"}`}>{d} أيام</button>
            ))}
          </div>
        </Field>
        <Field label="المدرب / قائد الفريق">
          <select className="input" value={course.trainer_id} onChange={(e) => setCourse({ ...course, trainer_id: e.target.value })}>
            <option value="">— اختر —</option>
            {trainers.map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}
          </select>
        </Field>
        <Field label="مشرف الباص">
          <select className="input" value={course.bus_supervisor_id} onChange={(e) => setCourse({ ...course, bus_supervisor_id: e.target.value })}>
            <option value="">— اختر —</option>
            {buses.map((t) => <option key={t.id} value={t.id}>{t.full_name}</option>)}
          </select>
        </Field>
        <Field label="عدد الفرق"><Stepper value={course.teams_count} min={1} max={20} onChange={(v) => setCourse({ ...course, teams_count: v })} /></Field>
        {id && (
          <Field label="حالة الدورة">
            <select className="input" value={course.status} onChange={(e) => setCourse({ ...course, status: e.target.value as Course["status"] })}>
              <option value="active">نشطة</option>
              <option value="completed">مكتملة</option>
              <option value="archived">مؤرشفة</option>
            </select>
          </Field>
        )}
      </div>

      <div className="card p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-bold text-navy">المشاركون ({rows.length})</h2>
          <div className="flex flex-wrap gap-2">
            <button className="btn-ghost btn-sm" onClick={() => setPasteOpen(true)}><ClipboardPaste className="h-4 w-4" /> لصق قائمة</button>
            <button className="btn-ghost btn-sm" onClick={distribute}><Shuffle className="h-4 w-4" /> توزيع على الفرق</button>
            <button className="btn-primary btn-sm" onClick={addRow}><Plus className="h-4 w-4" /> إضافة</button>
          </div>
        </div>
        <div className="mb-3 flex flex-wrap gap-2 text-xs">
          {Array.from({ length: course.teams_count }, (_, i) => i + 1).map((t) => (
            <span key={t} className="rounded-full bg-sand-light px-2.5 py-1">الفريق {t}: {teamCounts[t] || 0}</span>
          ))}
        </div>
        <div className="space-y-2">
          {rows.map((r, i) => (
            <div key={r.id} className="grid grid-cols-12 gap-2 rounded-2xl bg-sand-light/60 p-2">
              <input className="input col-span-12 sm:col-span-4" placeholder="الاسم" value={r.full_name} onChange={(e) => update(i, { full_name: e.target.value })} />
              <input className="input col-span-6 sm:col-span-3" placeholder="الجوال" dir="ltr" inputMode="tel" value={r.phone} onChange={(e) => update(i, { phone: e.target.value })} />
              <input className="input col-span-6 sm:col-span-3" placeholder="البريد" dir="ltr" type="email" value={r.email} onChange={(e) => update(i, { email: e.target.value })} />
              <select className="input col-span-9 sm:col-span-1 px-2" value={r.team} onChange={(e) => update(i, { team: Number(e.target.value) })} aria-label="الفريق">
                {Array.from({ length: course.teams_count }, (_, t) => t + 1).map((t) => <option key={t} value={t}>ف{t}</option>)}
              </select>
              <button className="col-span-3 grid place-items-center rounded-xl text-danger hover:bg-danger/10 sm:col-span-1" onClick={() => setRows((x) => x.filter((_, j) => j !== i))} aria-label="حذف">
                <Trash2 className="h-5 w-5" />
              </button>
            </div>
          ))}
          {!rows.length && <p className="py-4 text-center text-sm text-muted">أضف المشاركين يدويًا أو الصق قائمة كاملة دفعة واحدة.</p>}
        </div>
      </div>

      <div className="card p-5">
        <h2 className="mb-1 font-bold text-navy">خطة الأنشطة اليومية</h2>
        <p className="mb-3 text-xs text-muted">الأنشطة المختارة تظهر محددة مسبقًا للمدرب في تقييم كل يوم.</p>
        <div className="space-y-4">
          {Array.from({ length: course.days }, (_, i) => i + 1).map((d) => (
            <div key={d}>
              <div className="mb-2 text-sm font-semibold">اليوم {d}</div>
              <div className="flex flex-wrap gap-2">
                {(acts.data ?? []).map((a) => {
                  const on = (plan[d] ?? []).includes(a.id);
                  return (
                    <button key={a.id} type="button" onClick={() => togglePlan(d, a.id)} className={`chip ${on ? "bg-forest text-white" : "bg-sand-light text-ink"}`}>
                      {a.name_ar}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="fixed inset-x-0 bottom-16 z-30 border-t border-sand bg-white/95 p-3 backdrop-blur md:bottom-0">
        <div className="mx-auto max-w-6xl">
          <button className="btn-primary w-full" onClick={save} disabled={busy}><Save className="h-5 w-5" /> حفظ الدورة</button>
        </div>
      </div>

      <Modal open={pasteOpen} onClose={() => setPasteOpen(false)} title="لصق قائمة المشاركين"
        footer={<><button className="btn-primary flex-1" onClick={applyPaste}>إضافة</button><button className="btn-ghost" onClick={() => setPasteOpen(false)}>إلغاء</button></>}>
        <p className="mb-2 text-sm text-muted">سطر لكل مشارك: الاسم، الجوال، البريد، رقم الفريق (اختياري). يمكن النسخ مباشرة من Excel.</p>
        <textarea className="input min-h-[200px]" value={pasteText} onChange={(e) => setPasteText(e.target.value)} placeholder={"محمد العتيبي, 0501234567, m@mail.com, 1\nسارة القحطاني, 0559876543, , 2"} />
      </Modal>
    </div>
  );
}
