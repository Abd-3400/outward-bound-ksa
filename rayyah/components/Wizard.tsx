"use client";
/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { callApi, dataUrlBlob, finishImage, maskPng, postJson, readPhoto } from "@/lib/client";
import { ASSUMPTIONS, DEFAULT_ASSUMPTIONS, estimate, GROUP_LABEL } from "@/lib/economics";
import { checkFarmReady, checkLayout, countProtected, emptyMask, makeGrid, ROAD_SIDES, SIDE_LABEL, TIER_LABEL, TIERS, TYPE_LABEL, type PlanOption, type Tier } from "@/lib/plan";
import { asFarm, editFarm, farmErrors, loadProject, newProject, saveProject, type FarmDraft, type Project } from "@/lib/project";
import type { Content } from "@/lib/schema";
import { num, roughSar, sar } from "@/lib/text";
import BeforeAfter from "./BeforeAfter";
import GridPainter from "./GridPainter";
import PlanSvg, { TYPE_COLOR } from "./PlanSvg";
import { CopyButton, Failure, Field, Logo, NumberInput, Working } from "./ui";

const STEPS = ["المزرعة", "الحماية", "التوزيع", "الصورة", "التكلفة", "التسويق"];
type Job = "plan" | "image" | "content";

export default function Wizard() {
  const [p, setP] = useState<Project | null>(null);
  const [busy, setBusy] = useState<Partial<Record<Job, boolean>>>({});
  const [errors, setErrors] = useState<Partial<Record<Job | "photo", string>>>({});
  const [showErrors, setShowErrors] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const [unsaved, setUnsaved] = useState(false);
  const top = useRef<HTMLHeadingElement>(null);
  const latest = useRef<Project | null>(null);
  latest.current = p;

  useEffect(() => {
    loadProject().then((saved) => setP(saved ?? newProject()));
  }, []);
  // Painting saves after a short pause; steps and AI results save at once.
  const store = () => latest.current && saveProject(latest.current).then((ok) => setUnsaved(!ok));
  useEffect(() => {
    if (!p) return;
    const t = setTimeout(store, 400);
    return () => clearTimeout(t);
  }, [p]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => void store(), [p?.step, p?.photo, p?.plan, p?.image, p?.content]); // eslint-disable-line react-hooks/exhaustive-deps

  const farm = p && asFarm(p.farm);
  const grid = useMemo(() => (farm ? makeGrid(farm.widthM, farm.lengthM) : null), [farm?.widthM, farm?.lengthM]); // eslint-disable-line react-hooks/exhaustive-deps
  // Filter again before drawing: nothing reaches the screen on a protected cell.
  const options = useMemo<PlanOption[] | null>(
    () =>
      p?.plan && grid
        ? p.plan.map((o) => {
            const again = checkLayout(o.accepted, grid, p.mask, p.farm.roadSide);
            return { ...o, accepted: again.accepted, rejected: [...o.rejected, ...again.rejected], warnings: again.warnings };
          })
        : null,
    [p?.plan, p?.mask, p?.farm.roadSide, grid], // eslint-disable-line react-hooks/exhaustive-deps
  );

  if (!p) return <main className="loading" aria-busy="true"><Logo /></main>;

  const update = (patch: Partial<Project>) => setP((old) => ({ ...old!, ...patch }));
  const edit = (patch: Partial<FarmDraft>) => setP((old) => editFarm(old!, patch));
  const option = options?.find((o) => o.tier === p.tier) ?? null;
  const facilities = option?.accepted.map(({ type, label }) => ({ type, label: label.slice(0, 120) })) ?? [];
  const problems = farmErrors(p.farm);
  const notReady = farm && grid && p.mask.length ? checkFarmReady(p.mask, grid, farm.roadSide) : null;

  // The furthest step the current data allows.
  const reach = !farm ? 0 : notReady ? 1 : !option ? 2 : 5;
  const step = Math.min(p.step, reach);
  const locked = !!busy.plan;

  const go = (n: number) => {
    update({ step: n });
    setSelected(null);
    requestAnimationFrame(() => {
      window.scrollTo({ top: 0 });
      top.current?.focus({ preventScroll: true });
    });
  };

  /** Run one AI request. `apply` is skipped if its inputs changed meanwhile. */
  async function run<T>(job: Job, inputs: (s: Project) => unknown[], request: () => Promise<T>, apply: (r: T) => Partial<Project>) {
    const before = inputs(latest.current!);
    setBusy((b) => ({ ...b, [job]: true }));
    setErrors((e) => ({ ...e, [job]: undefined }));
    try {
      const result = await request();
      const now = inputs(latest.current!);
      if (before.every((v, i) => v === now[i])) update(apply(result));
    } catch (err) {
      setErrors((e) => ({ ...e, [job]: err instanceof Error ? err.message : "حدث خطأ غير متوقع." }));
    } finally {
      setBusy((b) => ({ ...b, [job]: false }));
    }
  }

  const makePlan = () =>
    run(
      "plan",
      (s) => [s.farm, s.mask],
      () => postJson<{ options: PlanOption[] }>("/api/plan", { farm, mask: p.mask, assumptions: p.assumptions }),
      (r) => ({ plan: r.options, image: null, content: null }),
    );

  const makeImage = () => {
    const { photo, tier, photoMask } = p;
    if (!photo) return;
    const keep = countProtected(photoMask) > 0 ? photoMask : null;
    return run(
      "image",
      (s) => [s.photo, s.plan],
      async () => {
        const form = new FormData();
        form.set("data", JSON.stringify({ crop: farm!.crop, facilities, width: photo.width, height: photo.height }));
        form.set("photo", await dataUrlBlob(photo.dataUrl), "farm.jpg");
        if (keep) form.set("mask", await maskPng(keep, photo.width, photo.height), "mask.png");
        const res = await callApi("/api/image", { body: form });
        return finishImage(await res.blob(), photo, keep);
      },
      (dataUrl) => ({ image: { dataUrl, tier, restored: !!keep } }),
    );
  };

  const makeContent = () => {
    const { tier } = p;
    return run(
      "content",
      (s) => [s.farm, s.plan],
      () => postJson<{ content: Content; unsupported: string[] }>("/api/content", { farm, facilities, ticket: p.assumptions.ticket }),
      (r) => ({ content: { data: r.content, tier, unsupported: r.unsupported } }),
    );
  };

  const pickPhoto = async (file: File | undefined) => {
    if (!file) return;
    setErrors((e) => ({ ...e, photo: undefined, image: undefined }));
    try {
      const photo = await readPhoto(file);
      const long = 16;
      const cols = photo.width >= photo.height ? long : Math.max(6, Math.round((long * photo.width) / photo.height));
      const rows = photo.width >= photo.height ? Math.max(6, Math.round((long * photo.height) / photo.width)) : long;
      update({ photo, photoMask: emptyMask(cols, rows), image: null });
    } catch (err) {
      setErrors((e) => ({ ...e, photo: err instanceof Error ? err.message : "تعذّرت قراءة الصورة." }));
    }
  };

  const photoPicker = (
    <div className="field">
      <span className="label">صورة المزرعة</span>
      <label className={p.photo ? "upload has" : "upload"}>
        <input type="file" accept="image/*" disabled={busy.image} onChange={(e) => { pickPhoto(e.target.files?.[0]); e.target.value = ""; }} />
        {p.photo && <img src={p.photo.dataUrl} alt="صورة المزرعة التي رفعتها" />}
        <span>{p.photo ? "تغيير الصورة" : "اختر صورة أو التقطها"}</span>
      </label>
      <p className={errors.photo ? "hint bad" : "hint"} role={errors.photo ? "alert" : undefined}>
        {errors.photo || "صورة نهارية تُظهر الأرض الفارغة والأشجار معاً. تُرسل إلى OpenAI عند توليد صورة «بعد التطوير» فقط."}
      </p>
    </div>
  );

  const tierTabs = (
    <div className="segmented wide" role="group" aria-label="الخيار">
      {TIERS.map((t) => (
        <button key={t} type="button" aria-pressed={p.tier === t} onClick={() => { update({ tier: t }); setSelected(null); }}>
          {TIER_LABEL[t]}
        </button>
      ))}
    </div>
  );

  const stale = (tier: Tier) => tier !== p.tier && <p className="note">أُعدّ هذا للخيار «{TIER_LABEL[tier]}»، والخيار المحدد الآن «{TIER_LABEL[p.tier]}».</p>;

  const heading = (title: string, text: string) => (
    <header className="step-head">
      <h1 ref={top} tabIndex={-1}>{title}</h1>
      <p>{text}</p>
    </header>
  );

  return (
    <>
      <header className="bar">
        <Logo />
        <button
          type="button"
          className="link"
          onClick={() => {
            if (!window.confirm("سيُحذف كل ما أدخلته وولّدته على هذا الجهاز. هل تريد البدء من جديد؟")) return;
            setErrors({});
            setShowErrors(false);
            setP(newProject());
          }}
        >
          مشروع جديد
        </button>
      </header>

      <nav className="steps" aria-label="مراحل المشروع">
        <ol>
          {STEPS.map((name, i) => (
            <li key={name} className={i < step ? "done" : i === step ? "now" : ""}>
              <button type="button" disabled={i > reach || (locked && i < 2)} aria-current={i === step ? "step" : undefined} onClick={() => go(i)}>
                <i aria-hidden />
                {name}
              </button>
            </li>
          ))}
        </ol>
      </nav>

      <main>
        {unsaved && <p className="note">لا يسمح متصفحك بالحفظ، فسيضيع المشروع عند إغلاق الصفحة.</p>}

        {step === 0 && (
          <section>
            {heading("مزرعتك وجهة، ومحصولك باقٍ", "أدخل بيانات مزرعتك في الطائف، ونقترح أين تستقبل الزوار دون أن نقترب من المزروع.")}
            <div className="card form">
              <Field label="اسم المزرعة (اختياري)">{(id) => <input id={id} maxLength={60} value={p.farm.name} onChange={(e) => edit({ name: e.target.value })} />}</Field>
              <div className="pair">
                <Field label="العرض" error={showErrors ? problems.widthM : undefined}>
                  {(id, d) => <NumberInput id={id} aria-describedby={d} aria-invalid={showErrors && !!problems.widthM} unit="م" value={p.farm.widthM} onChange={(widthM) => edit({ widthM })} />}
                </Field>
                <Field label="الطول" error={showErrors ? problems.lengthM : undefined}>
                  {(id, d) => <NumberInput id={id} aria-describedby={d} aria-invalid={showErrors && !!problems.lengthM} unit="م" value={p.farm.lengthM} onChange={(lengthM) => edit({ lengthM })} />}
                </Field>
              </div>
              <Field label="المحصول الرئيسي" hint="مثل: ورد، رمان، عنب، تين شوكي" error={showErrors ? problems.crop : undefined}>
                {(id, d) => <input id={id} aria-describedby={d} aria-invalid={showErrors && !!problems.crop} maxLength={80} value={p.farm.crop} onChange={(e) => edit({ crop: e.target.value })} />}
              </Field>
              <Field label="ميزانية التطوير" error={showErrors ? problems.budget : undefined}>
                {(id, d) => <NumberInput id={id} aria-describedby={d} aria-invalid={showErrors && !!problems.budget} unit="ر.س" value={p.farm.budget} onChange={(budget) => edit({ budget })} />}
              </Field>
              <Field label="جهة الطريق على المخطط" hint="سيكون المدخل على هذه الجهة. العرض أفقي والطول رأسي.">
                {(id, d) => (
                  <select id={id} aria-describedby={d} value={p.farm.roadSide} onChange={(e) => edit({ roadSide: e.target.value as FarmDraft["roadSide"] })}>
                    {ROAD_SIDES.map((s) => <option key={s} value={s}>{SIDE_LABEL[s]}</option>)}
                  </select>
                )}
              </Field>
              <Field label="ملاحظات للمخطط (اختياري)" hint="مثل: بئر في الزاوية، أو منطقة منحدرة">
                {(id, d) => <textarea id={id} aria-describedby={d} rows={2} maxLength={400} value={p.farm.notes} onChange={(e) => edit({ notes: e.target.value })} />}
              </Field>
              {photoPicker}
            </div>
          </section>
        )}

        {step === 1 && farm && grid && (
          <section>
            {heading("حدّد ما لا يُمس", "مرّر إصبعك فوق كل منطقة مزروعة. لن يوضع أي عنصر فوقها، ولا حتى ممر.")}
            <div className="card">
              <GridPainter mask={p.mask} onChange={(mask) => update({ mask, plan: null, image: null, content: null })} aspect={farm.widthM / farm.lengthM} label="شبكة المزرعة" roadSide={farm.roadSide} />
              <p className="hint">كل خلية تمثل {num(grid.cellW)} × {num(grid.cellH)} م. اترك هامشاً حول الجذور وخطوط الري.</p>
              {notReady && <p className="note">{notReady}</p>}
            </div>
          </section>
        )}

        {step === 2 && farm && grid && (
          <section>
            {heading("التوزيع المقترح", "ثلاثة تصاميم حول المناطق المحمية، مع سبب كل قرار.")}
            {busy.plan ? (
              <Working title="يدرس الذكاء الاصطناعي المخطط" note="قد يستغرق هذا بضع دقائق. أبقِ الصفحة مفتوحة." />
            ) : errors.plan ? (
              <Failure title="فشل توليد التوزيع" message={errors.plan} onRetry={makePlan} />
            ) : !option ? (
              <div className="card start">
                <p>المحمي {num(Math.round(countProtected(p.mask) * grid.cellW * grid.cellH))} م² من أصل {num(farm.widthM * farm.lengthM)} م².</p>
                <button type="button" className="btn primary" onClick={makePlan}>اقترح التوزيع</button>
              </div>
            ) : null}
            {option && !busy.plan && (
              <>
                {tierTabs}
                <div className="two">
                  <div className="card">
                    <PlanSvg grid={grid} mask={p.mask} roadSide={farm.roadSide} elements={option.accepted} selected={selected} onSelect={setSelected} />
                    <p className="hint">تصميم مبدئي، وليس مخططاً هندسياً. راجعه مع مهندس ومع الجهات المختصة قبل التنفيذ.</p>
                  </div>
                  <div>
                    <p className="summary">{option.summary}</p>
                    {option.warnings.length > 0 && (
                      <div className="note">
                        <strong>يحتاج هذا الخيار إلى مراجعة</strong>
                        <ul>{option.warnings.map((w) => <li key={w}>{w}</li>)}</ul>
                      </div>
                    )}
                    <ol className="reasons">
                      {option.accepted.map((e, i) => (
                        <li key={i} className={selected === i ? "on" : ""}>
                          <button type="button" aria-pressed={selected === i} onClick={() => setSelected(selected === i ? null : i)}>
                            <b style={{ background: TYPE_COLOR[e.type], color: e.type === "path" || e.type === "seating" ? "#2b3318" : "#fff" }}>{i + 1}</b>
                            <span>
                              <strong>{e.label}</strong>
                              <small>{TYPE_LABEL[e.type]}{e.type !== "path" && `، ${num(e.builtAreaM2)} م² مبنية`}</small>
                              <span className="why">{e.reason}</span>
                            </span>
                          </button>
                        </li>
                      ))}
                    </ol>
                    {option.rejected.length > 0 && (
                      <details className="rejected" open>
                        <summary>عناصر رفضناها ({num(option.rejected.length)})</summary>
                        <ul>{option.rejected.map((r, i) => <li key={i}><strong>{r.element.label}</strong>: {r.problems.join("، ")}</li>)}</ul>
                      </details>
                    )}
                    <button type="button" className="btn" onClick={() => { if (window.confirm("سيُستبدل التوزيع الحالي، وتُحذف الصورة والنصوص المبنية عليه. هل تريد المتابعة؟")) makePlan(); }}>اقترح توزيعاً آخر</button>
                  </div>
                </div>
              </>
            )}
          </section>
        )}

        {step === 3 && option && (
          <section>
            {heading("بعد التطوير", "صورة تخيلية لمزرعتك بمرافق الخيار الذي اخترته.")}
            {tierTabs}
            <div className="card">
              {busy.image ? (
                <Working title="يرسم الذكاء الاصطناعي الصورة" note="قد يستغرق هذا دقيقتين أو أكثر. أبقِ الصفحة مفتوحة." />
              ) : (
                <>
                  {errors.image && <Failure title="فشل توليد الصورة" message={errors.image} onRetry={p.photo ? makeImage : undefined} />}
                  {p.photo && p.image && (
                    <>
                      <BeforeAfter photo={p.photo} after={p.image.dataUrl} />
                      {stale(p.image.tier)}
                      <p className="note">
                        هذه صورة تخيلية، وقد لا تطابق المخطط أو الواقع.{" "}
                        {p.image.restored ? "أعدنا الأشجار التي حددتها من صورتك الأصلية، وقد يتغيّر ما حولها." : "طلبنا إبقاء الأشجار كما هي، لكن النموذج قد يغيّر بعضها، فقارن الصورتين."}
                      </p>
                      <a className="btn" href={p.image.dataUrl} download="rayyah-after.jpg">تنزيل الصورة</a>
                    </>
                  )}
                  {!p.photo ? photoPicker : (
                    <details className="trees" open={!p.image}>
                      <summary>ثبّت الأشجار في الصورة</summary>
                      <p className="hint">حدّد الأشجار التي يجب ألا تتغير، وسنعيدها من صورتك الأصلية بعد التوليد. اترك الأرض الفارغة دون تحديد.</p>
                      <GridPainter mask={p.photoMask} onChange={(photoMask) => update({ photoMask })} aspect={p.photo.width / p.photo.height} label="شبكة فوق صورة المزرعة" photo={p.photo.dataUrl} />
                    </details>
                  )}
                  {p.photo && !errors.image && (
                    <button type="button" className={p.image ? "btn" : "btn primary"} disabled={!p.photoMask.some((r) => r.includes("0"))} onClick={makeImage}>
                      {p.image ? "ولّد صورة أخرى" : "ولّد الصورة"}
                    </button>
                  )}
                </>
              )}
            </div>
          </section>
        )}

        {step === 4 && options && grid && farm && (
          <section>
            {heading("التكلفة والعائد", "كل الأرقام تقديرية، ومحسوبة من الافتراضات أدناه لا من دراسة سوق.")}
            <div className="options">
              {options.map((o) => {
                const e = estimate(o.accepted, grid, p.assumptions);
                const over = e.capex - farm.budget;
                return (
                  <article key={o.tier} className={p.tier === o.tier ? "card option on" : "card option"}>
                    <h2>{TIER_LABEL[o.tier]}</h2>
                    <p className="big">{roughSar(e.capex)}</p>
                    <p className={over > 0 ? "hint bad" : "hint"}>{over > 0 ? `أعلى من ميزانيتك بنحو ${roughSar(over)}` : "تكلفة إنشاء ضمن ميزانيتك"}</p>
                    <dl>
                      <div><dt>زوار اليوم</dt><dd>{num(Math.round(e.visitorsPerDay))}</dd></div>
                      <div><dt>الدخل السنوي</dt><dd>{roughSar(e.revenue)}</dd></div>
                      <div><dt>التشغيل السنوي</dt><dd>{roughSar(e.opex)}</dd></div>
                      <div className={e.net < 0 ? "total bad" : "total"}><dt>الصافي السنوي</dt><dd>{roughSar(e.net)}</dd></div>
                      <div><dt>استرداد التكلفة</dt><dd>{e.paybackYears === null ? "لا يتحقق" : e.paybackYears > 50 ? "أكثر من 50 سنة" : `${num(e.paybackYears)} سنة`}</dd></div>
                    </dl>
                    <p className="hint">{e.limitedBy === "parking" ? "عدد الزوار محدود بسعة المواقف." : "عدد الزوار محدود بسعة الجلسات."}</p>
                    {o.warnings.length > 0 && <p className="hint bad">التصميم ناقص، فالتقدير لا يشمل كل المرافق.</p>}
                    <button type="button" className={p.tier === o.tier ? "btn primary" : "btn"} aria-pressed={p.tier === o.tier} onClick={() => update({ tier: o.tier })}>
                      {p.tier === o.tier ? "الخيار المحدد" : "اختر"}
                    </button>
                  </article>
                );
              })}
            </div>
            <div className="card">
              <h2>الافتراضات</h2>
              <p className="note">هذه قيم أولية وضعناها للتجربة، وليست أسعار سوق. استبدلها بعروض أسعار ومعرفتك بالمنطقة، وتتحدث النتائج فوراً.</p>
              {(Object.keys(GROUP_LABEL) as (keyof typeof GROUP_LABEL)[]).map((g) => (
                <fieldset key={g}>
                  <legend>{GROUP_LABEL[g]}</legend>
                  <div className="assumptions">
                    {ASSUMPTIONS.filter((a) => a.group === g).map((a) => (
                      <label key={a.key}>
                        <span>{a.label}</span>
                        <NumberInput unit={a.unit} value={p.assumptions[a.key]} onChange={(n) => setP((old) => ({ ...old!, assumptions: { ...old!.assumptions, [a.key]: Math.min(a.max, n ?? 0) } }))} />
                      </label>
                    ))}
                  </div>
                </fieldset>
              ))}
              <button type="button" className="btn small" onClick={() => update({ assumptions: DEFAULT_ASSUMPTIONS })}>استعادة القيم الأولية</button>
              <p className="hint">الحساب لا يشمل الضرائب أو التمويل أو الإهلاك أو قيمة الأرض.</p>
            </div>
          </section>
        )}

        {step === 5 && option && (
          <section>
            {heading("عرّف الناس بمزرعتك", "وصف تسويقي ومنشور وصفحة حجز تجريبية للخيار الذي اخترته.")}
            {tierTabs}
            {busy.content ? (
              <Working title="يكتب الذكاء الاصطناعي النصوص" note="قد يستغرق هذا دقيقة." />
            ) : errors.content ? (
              <Failure title="فشل توليد النصوص" message={errors.content} onRetry={makeContent} />
            ) : !p.content ? (
              <div className="card start">
                <p>نكتب من بيانات مزرعتك فقط، دون إحصائيات أو شركاء أو وعود.</p>
                <button type="button" className="btn primary" onClick={makeContent}>اكتب النصوص</button>
              </div>
            ) : null}
            {p.content && !busy.content && (
              <>
                {stale(p.content.tier)}
                {p.content.unsupported.length > 0 && <p className="note">وردت في النص أرقام لم تدخلها: {p.content.unsupported.join("، ")}. راجعها أو احذفها قبل النشر.</p>}
                <article className="card copy">
                  <header><h2>الوصف التسويقي</h2><CopyButton text={p.content.data.description} /></header>
                  <p>{p.content.data.description}</p>
                </article>
                <article className="card copy">
                  <header><h2>المنشور</h2><CopyButton text={`${p.content.data.post}\n\n${tags(p.content.data)}`} /></header>
                  <p>{p.content.data.post}</p>
                  <p className="tags">{tags(p.content.data)}</p>
                </article>
                <article className="card copy">
                  <header><h2>صفحة الحجز</h2></header>
                  <p>صفحة تجريبية بسعر {sar(p.assumptions.ticket)} للزائر. لا تستقبل حجوزات ولا مدفوعات، وتظهر على هذا الجهاز فقط.</p>
                  <Link className="btn primary" href="/booking" onClick={() => void store()}>افتح صفحة الحجز</Link>
                </article>
                <p className="note">راجع النصوص قبل نشرها. المرافق ما زالت مقترحة، فلا تعلن عنها كأنها قائمة، وإذا نشرت الصورة فاذكر أنها تخيلية.</p>
                <button type="button" className="btn" onClick={makeContent}>أعد الكتابة</button>
              </>
            )}
          </section>
        )}
      </main>

      <footer className="foot">
        <div>
          {step > 0 && <button type="button" className="btn" disabled={locked && step <= 2} onClick={() => go(step - 1)}>السابق</button>}
          {step < 5 && (
            <button
              type="button"
              className="btn primary next"
              disabled={(step === 1 && !!notReady) || (step === 2 && (!option || locked))}
              onClick={() => {
                if (step === 0 && !farm) {
                  setShowErrors(true);
                  requestAnimationFrame(() => document.querySelector<HTMLElement>("[aria-invalid=true]")?.focus());
                } else go(step + 1);
              }}
            >
              التالي: {STEPS[step + 1]}
            </button>
          )}
        </div>
      </footer>
    </>
  );
}

const tags = (c: Content) => c.hashtags.map((h) => `#${h.replace(/^#/, "").trim().replace(/\s+/g, "_")}`).join(" ");
