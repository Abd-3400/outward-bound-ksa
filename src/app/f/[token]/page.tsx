"use client";
import { use, useEffect, useState } from "react";
import { Star } from "lucide-react";
import { sb } from "@/lib/supabase";
import { Logo, Landscape, Spinner } from "@/components/brand";
import { FEEDBACK_QUESTIONS } from "@/lib/journey/shared";

type Form = { name: string; course: string; submitted: boolean } | null;

/** Public post-camp survey (participants have no login). */
export default function FeedbackPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const [form, setForm] = useState<Form | undefined>(undefined);
  const [answers, setAnswers] = useState<number[]>([0, 0, 0, 0, 0]);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    if (!/^[0-9a-f-]{36}$/i.test(token)) return setForm(null);
    sb().rpc("get_feedback_form", { token }).then(({ data, error }) => setForm(error ? null : (data as Form)));
  }, [token]);

  const submit = async () => {
    if (answers.some((a) => !a)) return setErr("فضلًا أجب عن الأسئلة الخمسة");
    setBusy(true);
    const { data, error } = await sb().rpc("submit_feedback", { token, a1: answers[0], a2: answers[1], a3: answers[2], a4: answers[3], a5: answers[4], note: comment });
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
            <p className="px-1 text-sm text-muted">أهلًا {form.name.split(" ")[0]} 👋 خمسة أسئلة سريعة، من 1 (ضعيف) إلى 5 (ممتاز):</p>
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
