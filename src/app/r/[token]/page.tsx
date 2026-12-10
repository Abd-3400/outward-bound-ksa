import type { Metadata } from "next";
import { createClient } from "@supabase/supabase-js";
import { CompassRose, Landscape, Logo } from "@/components/brand";
import { LineChart, ScoreBar } from "@/components/ui";
import { CRITERIA, CORE_VALUES } from "@/lib/constants";
import { ShareBar } from "./share";

export const dynamic = "force-dynamic";

interface PublicReport {
  participant: { name: string; team: number };
  course: { name: string; group_number: string | null; start_date: string; days: number };
  trainer: string | null;
  report: { strengths: string; improvements: string; advice: string; trainer_message: string; approved_at: string };
  days: ({ day: number; avg: number; activities: string[] } & Record<string, number>)[];
}

async function load(token: string): Promise<PublicReport | null> {
  if (!/^[0-9a-f-]{36}$/i.test(token)) return null;
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, { auth: { persistSession: false } });
  const { data } = await db.rpc("get_public_report", { token });
  return (data as PublicReport) ?? null;
}

export async function generateMetadata({ params }: { params: Promise<{ token: string }> }): Promise<Metadata> {
  const r = await load((await params).token);
  return {
    title: r ? `رحلة ${r.participant.name} — أوتوورد باوند السعودية` : "تقرير المشارك",
    description: r ? `تقرير رحلة التعلّم التجريبي في «${r.course.name}»` : undefined,
    robots: { index: false, follow: false },
  };
}

export default async function PublicReportPage({ params }: { params: Promise<{ token: string }> }) {
  const r = await load((await params).token);
  if (!r)
    return (
      <div className="grid min-h-screen place-items-center bg-sand-light p-6 text-center">
        <div>
          <CompassRose className="mx-auto h-16 w-16 text-navy/40" />
          <h1 className="mt-4 text-xl font-bold text-navy">التقرير غير متاح بعد</h1>
          <p className="mt-1 text-muted">قد يكون المدرب ما زال يراجعه. حاول لاحقًا 🌄</p>
        </div>
      </div>
    );

  const avgOf = (k: string) => (r.days.length ? r.days.reduce((a, d) => a + (d[k] ?? 0), 0) / r.days.length : 0);
  const date = new Date(r.course.start_date + "T00:00:00").toLocaleDateString("ar-SA-u-nu-latn-ca-gregory", { year: "numeric", month: "long", day: "numeric" });
  const paras = (t: string) => t.split(/\n+/).filter(Boolean).map((x, i) => <p key={i} className="leading-8">{x.replace(/^[-•*]\s*/, "• ")}</p>);

  return (
    <div className="min-h-screen bg-sand-light py-6 print:bg-white print:py-0">
      <div className="mx-auto max-w-3xl px-3">
        <article className="relative overflow-hidden rounded-[2rem] border-[10px] border-double border-navy/20 bg-white shadow-xl print:border-navy/40 print:shadow-none">
          {/* watermark */}
          <CompassRose accent={false} className="pointer-events-none absolute left-1/2 top-1/2 h-[560px] w-[560px] -translate-x-1/2 -translate-y-1/2 text-navy/[0.04]" />

          <header className="topo-dark relative px-6 pb-10 pt-6 text-center text-white">
            <div className="mx-auto w-fit rounded-2xl bg-white px-4 py-2"><Logo className="h-12" /></div>
            <p className="mt-4 text-sm tracking-wide text-sand">منصة وطنية للتعلّم التجريبي</p>
            <h1 className="mt-2 text-lg font-semibold text-sand">شهادة رحلة تعلّم</h1>
            <div className="mx-auto mt-3 h-px w-24 bg-desert" />
            <h2 className="mt-3 text-3xl font-bold sm:text-4xl">{r.participant.name}</h2>
            <p className="mt-3 text-sand">
              أتمّ بنجاح رحلة «<b className="text-white">{r.course.name}</b>»
              <br />
              {r.course.days} أيام · بدءًا من {date}
            </p>
          </header>

          <div className="relative space-y-8 px-6 py-8 sm:px-10">
            {r.days.length > 0 && (
              <section>
                <h3 className="mb-3 text-lg font-bold text-navy">رحلتك يومًا بيوم</h3>
                <div className="rounded-2xl bg-sand-light/70 p-3">
                  <LineChart points={r.days.map((d) => Number(d.avg))} labels={r.days.map((d) => `اليوم ${d.day}`)} />
                </div>
                <ol className="mt-4 space-y-3">
                  {r.days.map((d) => (
                    <li key={d.day} className="flex gap-3">
                      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-desert font-bold text-white">{d.day}</span>
                      <div className="pt-1.5">
                        <div className="font-semibold">اليوم {d.day}</div>
                        <div className="text-sm text-muted">{d.activities.length ? d.activities.join(" · ") : "مغامرة في الطبيعة"}</div>
                      </div>
                    </li>
                  ))}
                </ol>
              </section>
            )}

            {r.days.length > 0 && (
              <section className="grid gap-3 sm:grid-cols-2">
                {CRITERIA.map((c) => <ScoreBar key={c.key} label={c.label} value={avgOf(c.key)} />)}
              </section>
            )}

            <section className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-2xl border-s-4 border-forest bg-forest/5 p-4">
                <h3 className="mb-2 font-bold text-forest">نقاط قوتك</h3>
                <div className="text-ink/90">{paras(r.report.strengths)}</div>
              </div>
              <div className="rounded-2xl border-s-4 border-desert bg-desert/5 p-4">
                <h3 className="mb-2 font-bold text-desert">مساحات للنمو</h3>
                <div className="text-ink/90">{paras(r.report.improvements)}</div>
              </div>
            </section>

            <section className="rounded-2xl bg-navy/5 p-4">
              <h3 className="mb-2 font-bold text-navy">نصيحة للمرحلة القادمة</h3>
              <div className="text-ink/90">{paras(r.report.advice)}</div>
            </section>

            <section className="relative rounded-2xl bg-sand/60 p-6 text-center">
              <span className="absolute right-4 top-1 text-6xl leading-none text-desert/30">”</span>
              <h3 className="mb-2 font-bold text-navy">رسالة من مدربك</h3>
              <div className="text-lg text-ink/90">{paras(r.report.trainer_message)}</div>
              {r.trainer && <p className="mt-3 font-semibold text-desert">— {r.trainer}</p>}
            </section>

            <div className="flex flex-wrap justify-center gap-2">
              {CORE_VALUES.map((v) => <span key={v.label} className="rounded-full bg-navy/5 px-3 py-1 text-xs font-semibold text-navy">{v.label}</span>)}
            </div>
          </div>
          <Landscape night className="h-28 w-full" />
        </article>
        <ShareBar name={r.participant.name} course={r.course.name} />
      </div>
    </div>
  );
}
