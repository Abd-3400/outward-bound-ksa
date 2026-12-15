"use client";
import { use, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Logo, Landscape, Spinner } from "@/components/brand";
import { Scale } from "@/components/Scale";
import { sb } from "@/lib/supabase";
import { SELF_ITEMS } from "@/lib/assess";

type Form = { name: string; course: string; phase: "pre" | "followup"; submitted: boolean } | null;

/** Public self-assessment before the course (?p=pre) and a month after it (?p=followup). */
export default function AssessmentPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const phase = useSearchParams().get("p") === "followup" ? "followup" : "pre";
  const [form, setForm] = useState<Form | undefined>(undefined);
  const [vals, setVals] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [err, setErr] = useState("");

  useEffect(() => {
    if (!/^[0-9a-f-]{36}$/i.test(token)) return setForm(null);
    sb().rpc("get_assessment_form", { token, p_phase: phase }).then(({ data, error }) => setForm(error || !data ? null : (data as Form)));
  }, [token, phase]);

  const submit = async () => {
    if (SELF_ITEMS.some((q) => !vals[q.key])) return setErr("فضلًا أجب عن البنود الخمسة");
    setBusy(true);
    const { data, error } = await sb().rpc("submit_assessment", { token, p_phase: phase, vals: SELF_ITEMS.map((q) => vals[q.key]) });
    setBusy(false);
    if (error || !data) return setErr("تعذّر الإرسال، حاول مرة أخرى");
    setDone(true);
  };

  const pre = phase === "pre";
  return (
    <main className="min-h-screen bg-sand-light">
      <div className="topo-dark relative overflow-hidden px-5 pb-10 pt-8 text-center text-white">
        <div className="mx-auto mb-4 inline-block rounded-2xl bg-white px-3 py-2"><Logo className="h-9" /></div>
        <h1 className="text-2xl font-bold">{pre ? "قبل أن نبدأ" : "بعد شهر من الرحلة"}</h1>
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
            <p className="mt-1 text-muted">{pre ? "نراك في الرحلة قريبًا." : "سعداء أنك ما زلت معنا."}</p>
          </div>
        )}
        {form && !form.submitted && !done && (
          <>
            <p className="px-1 text-sm text-muted">
              أهلًا {form.name.split(" ")[0]} 👋 {pre ? "قبل الرحلة، كيف ترى نفسك اليوم في كل مما يلي؟ لا توجد إجابة صحيحة أو خاطئة." : "بعد شهر من الرحلة، كيف ترى نفسك الآن؟"} من 1 (ضعيف) إلى 5 (ممتاز):
            </p>
            <div className="card space-y-2 p-4">
              {SELF_ITEMS.map((q) => <Scale key={q.key} label={q.label} value={vals[q.key] ?? 0} onChange={(n) => { setVals((s) => ({ ...s, [q.key]: n })); setErr(""); }} />)}
            </div>
            {err && <p className="text-center text-sm font-semibold text-danger">{err}</p>}
            <button className="btn-primary w-full" disabled={busy} onClick={submit}>{busy ? "جارٍ الإرسال…" : "إرسال"}</button>
          </>
        )}
      </div>
    </main>
  );
}
