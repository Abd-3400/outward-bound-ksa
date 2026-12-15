"use client";
import { use, useEffect, useState } from "react";
import { Star } from "lucide-react";
import { sb } from "@/lib/supabase";
import { Logo, Landscape, Spinner } from "@/components/brand";
import { FEEDBACK_QUESTIONS } from "@/lib/journey/shared";
import { ACTIVITY_ITEMS, INSTRUCTOR_ITEMS, SELF_ITEMS } from "@/lib/assess";
import { Scale } from "@/components/Scale";

type Named = { id: string; name: string };
type Form = { name: string; course: string; submitted: boolean; instructors: Named[]; activities: Named[] } | null;
type Scores = Record<string, number>;

/** Public post-course survey (participants have no login): the experience, each instructor, each activity, and themselves. */
export default function FeedbackPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const [form, setForm] = useState<Form | undefined>(undefined);
  const [answers, setAnswers] = useState<number[]>([0, 0, 0, 0, 0]);
  const [instr, setInstr] = useState<Record<string, Scores>>({});
  const [act, setAct] = useState<Record<string, Scores>>({});
  const [self, setSelf] = useState<Scores>({});
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    if (!/^[0-9a-f-]{36}$/i.test(token)) return setForm(null);
    sb().rpc("get_feedback_form", { token }).then(({ data, error }) => setForm(error || !data ? null : ({ instructors: [], activities: [], ...(data as object) } as unknown as Form)));
  }, [token]);

  const submit = async () => {
    if (!form) return;
    if (answers.some((a) => !a)) return setErr("فضلًا أجب عن أسئلة التجربة الخمسة");
    if (form.instructors.some((i) => INSTRUCTOR_ITEMS.some((q) => !instr[i.id]?.[q.key]))) return setErr("فضلًا قيّم كل مدرب في البنود الخمسة");
    if (form.activities.some((a) => ACTIVITY_ITEMS.some((q) => !act[a.id]?.[q.key]))) return setErr("فضلًا قيّم كل نشاط");
    if (SELF_ITEMS.some((q) => !self[q.key])) return setErr("فضلًا قيّم نفسك في البنود الخمسة");
    setBusy(true);
    const { data, error } = await sb().rpc("submit_course_feedback", {
      token, answers, note: comment,
      instructors: form.instructors.map((i) => ({ id: i.id, ...instr[i.id] })),
      activities: form.activities.map((a) => ({ id: a.id, ...act[a.id] })),
      self,
    });
    setBusy(false);
    if (error || !data) return setErr("تعذّر الإرسال، حاول مرة أخرى");
    setDone(true);
  };

  return (
    <main className="min-h-screen bg-sand-light">
      <div className="topo-dark relative overflow-hidden px-5 pb-10 pt-8 text-center text-white">
        <div className="mx-auto mb-4 inline-block rounded-2xl bg-white px-3 py-2"><Logo className="h-9" /></div>
        <h1 className="text-2xl font-bold">رأيك يهمنا</h1>
        {form && <p className="mt-1 text-sand">{form.course}</p>}
        <Landscape className="absolute inset-x-0 bottom-0 h-10 w-full opacity-60" />
      </div>
      <div className="mx-auto -mt-4 max-w-lg space-y-3 px-4 pb-12">
        {form === undefined && <Spinner />}
        {form === null && <div className="card p-6 text-center">الرابط غير صحيح.</div>}
        {form && (form.submitted || done) && (
          <div className="card p-8 text-center">
            <div className="text-4xl">🌿</div>
            <h2 className="mt-2 text-xl font-bold text-navy">شكرًا {form.name.split(" ")[0]}!</h2>
            <p className="mt-1 text-muted">وصلنا تقييمك، ويساعدنا على تحسين الرحلات القادمة.</p>
          </div>
        )}
        {form && !form.submitted && !done && (
          <>
            <p className="px-1 text-sm text-muted">أهلًا {form.name.split(" ")[0]} 👋 أسئلة قصيرة (دقيقتان تقريبًا)، من 1 (ضعيف) إلى 5 (ممتاز):</p>

            <h2 className="px-1 pt-2 font-bold text-navy">التجربة</h2>
            {FEEDBACK_QUESTIONS.map((q, i) => (
              <div key={i} className="card p-4">
                <div className="mb-2 font-semibold">{i + 1}. {q}</div>
                <div className="flex justify-center gap-1" dir="ltr">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button key={n} onClick={() => { setAnswers((a) => a.map((x, j) => (j === i ? n : x))); setErr(""); }} className="p-1 active:scale-90" aria-label={`${n}`}>
                      <Star className={`h-10 w-10 ${n <= answers[i] ? "fill-desert-light text-desert" : "text-sand-dark"}`} />
                    </button>
                  ))}
                </div>
              </div>
            ))}

            {form.instructors.length > 0 && <h2 className="px-1 pt-2 font-bold text-navy">المدربون</h2>}
            {form.instructors.map((ins) => (
              <div key={ins.id} className="card space-y-2 p-4">
                <div className="font-semibold">{ins.name}</div>
                {INSTRUCTOR_ITEMS.map((q) => (
                  <Scale key={q.key} label={q.label} value={instr[ins.id]?.[q.key] ?? 0}
                    onChange={(n) => { setInstr((s) => ({ ...s, [ins.id]: { ...s[ins.id], [q.key]: n } })); setErr(""); }} />
                ))}
              </div>
            ))}

            {form.activities.length > 0 && <h2 className="px-1 pt-2 font-bold text-navy">الأنشطة</h2>}
            {form.activities.map((a) => (
              <div key={a.id} className="card space-y-2 p-4">
                <div className="font-semibold">{a.name}</div>
                {ACTIVITY_ITEMS.map((q) => (
                  <Scale key={q.key} label={q.label} value={act[a.id]?.[q.key] ?? 0}
                    onChange={(n) => { setAct((s) => ({ ...s, [a.id]: { ...s[a.id], [q.key]: n } })); setErr(""); }} />
                ))}
              </div>
            ))}

            <h2 className="px-1 pt-2 font-bold text-navy">قيّم نفسك بعد الرحلة</h2>
            <div className="card space-y-2 p-4">
              <p className="text-xs text-muted">كيف ترى نفسك الآن في كل مما يلي؟</p>
              {SELF_ITEMS.map((q) => (
                <Scale key={q.key} label={q.label} value={self[q.key] ?? 0} onChange={(n) => { setSelf((s) => ({ ...s, [q.key]: n })); setErr(""); }} />
              ))}
            </div>

            <div className="card p-4">
              <div className="mb-2 font-semibold">تعليق (اختياري)</div>
              <textarea className="input min-h-[100px]" maxLength={2000} value={comment} onChange={(e) => setComment(e.target.value)} placeholder="ما أكثر شيء أعجبك؟ وما الذي نحسّنه؟" />
            </div>
            {err && <p className="text-center text-sm font-semibold text-danger">{err}</p>}
            <button className="btn-primary w-full" disabled={busy} onClick={submit}>{busy ? "جارٍ الإرسال…" : "إرسال التقييم"}</button>
          </>
        )}
      </div>
    </main>
  );
}
