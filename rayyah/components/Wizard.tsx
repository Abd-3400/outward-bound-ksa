"use client";
/* eslint-disable @next/next/no-img-element */
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { callApi, dataUrlBlob, finishImage, griddedPhoto, keepMask, maskPng, planOnPhoto, postJson, readPhoto } from "@/lib/client";
import { KIND_COLOR, TYPE_COLOR } from "@/lib/colors";
import { ASSUMPTIONS, DEFAULT_ASSUMPTIONS, estimate, GROUP_LABEL } from "@/lib/economics";
import { countKind, gardenM2, KIND_LABEL, KINDS, makeGrid, resolveOption, ROAD_SIDES, SIDE_LABEL, TIER_LABEL, TIERS, TYPE_LABEL, type PlanOption, type RawOption, type RoadSide, type Terrain } from "@/lib/plan";
import { harvestMonths, type YearSeason } from "@/lib/seasons";
import { asFarm, designKey, editFarm, farmErrors, loadProject, newProject, noDesign, photoGrid, photoLength, saveProject, seasonBasis, terrainProblem, type FarmDraft, type Project } from "@/lib/project";
import { MAX_PLACE, SEASON_LABEL, SEASONS, type Content, type Season, type SeasonPlan } from "@/lib/schema";
import { num, roughSar, sar } from "@/lib/text";
import BeforeAfter from "./BeforeAfter";
import CropPicker from "./CropPicker";
import PlanPicture from "./PlanPicture";
import PlanSvg from "./PlanSvg";
import { CropCalendar, SeasonTabs } from "./SeasonPlans";
import TerrainMap from "./TerrainMap";
import { CopyButton, Failure, Field, Logo, NumberInput, Working } from "./ui";

const STEPS = ["المزرعة", "التحليل", "التوزيع", "الصورة", "التكلفة", "التسويق"];
type Job = "terrain" | "plan" | "image" | "content" | "seasons";

interface Props {
  provider: "gemini" | "openai";
  /** Whether the server can turn the photo into a realistic "after" picture. */
}

export default function Wizard({ provider }: Props) {
  const [p, setP] = useState<Project | null>(null);
  const [busy, setBusy] = useState<Partial<Record<Job, boolean>>>({});
  const [errors, setErrors] = useState<Partial<Record<Job | "photo", string>>>({});
  const [left, setLeft] = useState<number | null>(null);
  const [showErrors, setShowErrors] = useState(false);
  const [selected, setSelected] = useState<number | null>(null);
  const [fixing, setFixing] = useState(false);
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
  useEffect(() => void store(), [p?.step, p?.photo, p?.terrain, p?.plan, p?.image, p?.content, p?.seasonPlans]); // eslint-disable-line react-hooks/exhaustive-deps

  const farm = p && asFarm(p.farm, p.photo);
  const grid = useMemo(() => (farm ? makeGrid(farm.widthM, farm.lengthM) : null), [farm?.widthM, farm?.lengthM]); // eslint-disable-line react-hooks/exhaustive-deps
  // The rules run here on every render of a design, not only on the server.
  const options = useMemo<PlanOption[] | null>(
    () => (p?.plan && p.terrain && grid ? p.plan.map((o) => resolveOption(o, p.terrain!, grid, p.farm.roadSide, p.declined[o.tier])) : null),
    [p?.plan, p?.terrain, p?.declined, p?.farm.roadSide, grid], // eslint-disable-line react-hooks/exhaustive-deps
  );

  if (!p) return <main className="loading" aria-busy="true"><Logo /></main>;

  const update = (patch: Partial<Project>) => setP((old) => ({ ...old!, ...patch }));
  const edit = (patch: Partial<FarmDraft>) => setP((old) => editFarm(old!, patch));
  const option = options?.find((o) => o.tier === p.tier) ?? null;
  const beds = option && grid ? Math.round(gardenM2(option.accepted, grid)) : 0;
  const badMoves = option?.relocations.filter((r) => r.status === "rejected") ?? [];
  const facilities = [...new Map(option?.accepted.map(({ type, label }) => [`${type}:${label}`, { type, label: label.slice(0, 120) }])).values()];
  const problems = farmErrors(p.farm, p.photo);
  const notReady = terrainProblem(p);
  const cellM2 = grid ? grid.cellW * grid.cellH : 0;
  const area = (cells: number) => num(Math.round((cells * cellM2) / 10) * 10);

  // The furthest step the current data allows.
  const reach = !farm ? 0 : notReady ? 1 : !option ? 2 : 5;
  const step = Math.min(p.step, reach);
  const locked = !!busy.plan || !!busy.terrain;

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

  const analyze = () => {
    const { photo } = latest.current!;
    if (!photo || !farm) return;
    const g = photoGrid(photo);
    return run(
      "terrain",
      (s) => [s.photo],
      async () => {
        const form = new FormData();
        form.set("data", JSON.stringify({ crops: farm.crops, cols: g.cols, rows: g.rows, width: photo.width, height: photo.height }));
        form.set("photo", await dataUrlBlob(photo.dataUrl), "farm.jpg");
        form.set("grid", await griddedPhoto(photo, g), "grid.jpg");
        const res = await callApi("/api/analyze", { body: form });
        return (await res.json()) as { terrain: Terrain; roadSide: RoadSide; observations: string[] };
      },
      (r) => ({ terrain: r.terrain, observations: r.observations, farm: { ...latest.current!.farm, roadSide: r.roadSide }, ...noDesign() }),
    );
  };

  const makePlan = () =>
    run(
      "plan",
      (s) => [s.farm, s.terrain],
      () => postJson<{ options: RawOption[] }>("/api/plan", { farm, terrain: p.terrain, assumptions: p.assumptions }),
      (r) => ({ ...noDesign(), plan: r.options }),
    );

  const makeImage = () => {
    const { photo } = p;
    if (!photo || !option || !grid) return;
    const design = designKey(p);
    const keep = keepMask(option, grid);
    return run(
      "image",
      (s) => [s.photo, s.plan],
      async () => {
        const form = new FormData();
        form.set("data", JSON.stringify({ crops: farm!.crops, facilities, moves: option.relocations.filter((r) => r.status === "moved").length, width: photo.width, height: photo.height }));
        form.set("photo", await dataUrlBlob(photo.dataUrl), "farm.jpg");
        form.set("plan", await planOnPhoto(photo, option, grid), "plan.jpg");
        form.set("mask", await maskPng(keep, photo.width, photo.height), "mask.png");
        const res = await callApi("/api/image", { body: form });
        setLeft(Number(res.headers.get("X-Images-Left")?.[0] ?? 0));
        return finishImage(await res.blob(), photo, keep);
      },
      (dataUrl) => ({ image: { dataUrl, design } }),
    );
  };

  const makeSeasons = () => {
    const { crops } = farm!;
    const { place } = p;
    const basis = seasonBasis(p);
    return run(
      "seasons",
      (s) => [s.farm, s.harvest, s.place],
      () => postJson<{ plans: SeasonPlan[]; unsupported: string[] }>("/api/seasons", { crops, calendar: Object.fromEntries(crops.map((c) => [c, harvestMonths(c, p.harvest)])), place, facilities }),
      (r) => ({ seasonPlans: { ...r, basis } }),
    );
  };

  const makeContent = (season: Season = p.season) => {
    const { place } = p;
    const design = designKey(p);
    return run(
      "content",
      (s) => [s.farm, s.plan],
      () => postJson<{ content: Content; unsupported: string[] }>("/api/content", { farm, season, place, observations: p.observations.slice(0, 8).map((o) => o.slice(0, 400)), facilities, ticket: p.assumptions.ticket }),
      (r) => ({ content: { data: r.content, design, unsupported: r.unsupported, season, place } }),
    );
  };

  const pickPhoto = async (file: File | undefined) => {
    if (!file) return;
    setErrors((e) => ({ ...e, photo: undefined, image: undefined }));
    try {
      const { photo, widthM } = await readPhoto(file);
      setP((old) => ({ ...old!, photo, terrain: null, observations: [], farm: { ...old!.farm, widthM }, ...noDesign() }));
      setErrors((e) => ({ ...e, terrain: undefined, plan: undefined }));
    } catch (err) {
      setErrors((e) => ({ ...e, photo: err instanceof Error ? err.message : "تعذّرت قراءة الصورة." }));
    }
  };

  const photoPicker = (
    <div className="field">
      <span className="label">صورة الدرون</span>
      <label className={p.photo ? "upload has" : "upload"}>
        <input type="file" accept="image/*" disabled={busy.image || locked} aria-invalid={showErrors && !!problems.photo} onChange={(e) => { pickPhoto(e.target.files?.[0]); e.target.value = ""; }} />
        {p.photo && <img src={p.photo.dataUrl} alt="صورة الدرون التي رفعتها" />}
        <span>{p.photo ? "تغيير الصورة" : "ارفع صورة من الأعلى"}</span>
      </label>
      <p className={errors.photo || (showErrors && problems.photo) ? "hint bad" : "hint"} role={errors.photo ? "alert" : undefined}>
        {errors.photo || (showErrors && problems.photo) || "وجّه الكاميرا إلى الأسفل تماماً، وأظهر المزرعة كاملة مع الطريق المؤدي إليها."}
      </p>
      <div className="note privacy">
        <p><strong>أين تذهب بياناتك؟</strong></p>
        {provider === "openai" ? (
          <p>تُرسل الصورة وبيانات المزرعة إلى <strong>OpenAI</strong> للتحليل والتوزيع والنصوص. بحسب OpenAI، لا تُستخدم هذه البيانات لتدريب نماذجها افتراضياً، وقد تحتفظ بها حتى 30 يوماً لرصد إساءة الاستخدام.</p>
        ) : (
          <p>تُرسل الصورة وبيانات المزرعة إلى <strong>Google Gemini</strong> للتحليل والتوزيع والنصوص. قد تستخدمها Google لتحسين منتجاتها، وقد يطّلع عليها مراجعون.</p>
        )}
        <p>إذا ضغطت «ولّد الصورة»، تُرسل صورة مزرعتك والمخطط وأسماء المحاصيل والمرافق إلى <strong>OpenAI</strong>{provider !== "openai" && ". بحسب OpenAI، لا تستخدمها لتدريب نماذجها افتراضياً، وقد تحتفظ بها حتى 30 يوماً"}. ولنحسب حد الصور، نحفظ رقماً عشوائياً في متصفحك وعدد صورك، ولا نحفظ الصورة.</p>
        <p>لا ترفع صورة فيها أشخاص، ولا تكتب معلومات خاصة.</p>
      </div>
      {p.photo?.oblique && <p className="note">بيانات الدرون تشير إلى أن الكاميرا كانت مائلة. الصورة المائلة تعطي مساحات خاطئة، والأفضل صورة عمودية.</p>}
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

  const stale = (design: string) => design !== designKey(p) && <p className="note">أُعدّ هذا لتصميم مختلف عن المحدد الآن. ولّده من جديد ليطابقه.</p>;

  const heading = (title: string, text: string) => (
    <header className="step-head">
      <p className="count">الخطوة {step + 1} من {STEPS.length}</p>
      <h1 ref={top} tabIndex={-1}>{title}</h1>
      <p>{text}</p>
    </header>
  );

  return (
    <>
      <header className="bar">
        <Link href="/" aria-label="رَيّة، الصفحة الرئيسية" className="home-link"><Logo /></Link>
        <button
          type="button"
          className="link"
          onClick={() => {
            if (!window.confirm("سيُحذف كل ما أدخلته وولّدته على هذا الجهاز. هل تريد البدء من جديد؟")) return;
            setErrors({});
            setShowErrors(false);
            setFixing(false);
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
              <button type="button" disabled={i > reach || (locked && i < step)} aria-current={i === step ? "step" : undefined} onClick={() => go(i)}>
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
            {heading("مزرعتك وجهة، ومحصولك باقٍ", "صوّر مزرعتك في الطائف بالدرون، ونحلل مساحاتها ونقترح أين تستقبل الزوار.")}
            <div className="card form">
              {photoPicker}
              <Field
                label="عرض الأرض الظاهرة في الصورة"
                hint={p.photo?.altitudeM ? `حسبناه من بيانات الدرون على ارتفاع ${num(p.photo.altitudeM)} م فوق نقطة الإقلاع. عدّله إن لم يكن دقيقاً.` : "المسافة بين يمين الصورة ويسارها على الأرض. يمكنك قياسها من خرائط Google."}
                error={showErrors ? problems.widthM : undefined}
              >
                {(id, d) => <NumberInput id={id} aria-describedby={d} aria-invalid={showErrors && !!problems.widthM} unit="م" value={p.farm.widthM} onChange={(widthM) => edit({ widthM })} />}
              </Field>
              {p.photo && p.farm.widthM && !problems.widthM && (
                <p>
                  الصورة تغطي {num(Math.round(p.farm.widthM))} × {num(Math.round(photoLength(p.farm.widthM, p.photo)))} م.
                </p>
              )}
              <CropPicker value={p.farm.crops} onChange={(crops) => edit({ crops })} error={showErrors ? problems.crops : undefined} />
              <Field label="ميزانية التطوير" error={showErrors ? problems.budget : undefined}>
                {(id, d) => <NumberInput id={id} aria-describedby={d} aria-invalid={showErrors && !!problems.budget} unit="ر.س" value={p.farm.budget} onChange={(budget) => edit({ budget })} />}
              </Field>
              <Field label="اسم المزرعة (اختياري)">{(id) => <input id={id} maxLength={60} value={p.farm.name} onChange={(e) => edit({ name: e.target.value })} />}</Field>
              <Field label="ملاحظات للمخطط (اختياري)" hint="مثل: أشجار معمرة لا تُنقل، أو جزء منحدر">
                {(id, d) => <textarea id={id} aria-describedby={d} rows={2} maxLength={400} value={p.farm.notes} onChange={(e) => edit({ notes: e.target.value })} />}
              </Field>
            </div>
          </section>
        )}

        {step === 1 && farm && (
          <section>
            {heading("تحليل المزرعة", "ما فهمناه من صورة الدرون. المزروع محمي، ونخطط على الأرض الفارغة والطرق القائمة.")}
            {busy.terrain ? (
              <Working title="يحلل الذكاء الاصطناعي الصورة" note="قد يستغرق هذا دقيقتين أو أكثر. أبقِ الصفحة مفتوحة." />
            ) : errors.terrain ? (
              <Failure title="فشل تحليل الصورة" message={errors.terrain} onRetry={analyze} />
            ) : !p.terrain ? (
              <div className="card start">
                <p>نقسم الصورة إلى مربعات، ونحدد في كل منها المزروع والفارغ والطرق والمباني.</p>
                <button type="button" className="btn primary" onClick={analyze}>حلّل الصورة</button>
              </div>
            ) : null}
            {p.terrain && p.photo && !busy.terrain && (
              <div className="two">
                <div className="card">
                  <TerrainMap terrain={p.terrain} photo={p.photo} roadSide={p.farm.roadSide} onChange={fixing && !locked ? (terrain) => update({ terrain, ...noDesign() }) : undefined} />
                  {fixing && <p className="hint">اختر الصنف، ثم مرّر إصبعك فوق المربعات الخاطئة.</p>}
                  <button type="button" className="btn small" aria-pressed={fixing} disabled={locked} onClick={() => setFixing(!fixing)}>{fixing ? "انتهيت من التصحيح" : "صحّح خطأً في التحليل"}</button>
                </div>
                <div>
                  <dl className="areas">
                    {KINDS.map((k) => {
                      const n = countKind(p.terrain!, k);
                      return n > 0 && (
                        <div key={k}>
                          <dt><i style={{ background: KIND_COLOR[k] }} />{KIND_LABEL[k]}</dt>
                          <dd>{area(n)} م²</dd>
                        </div>
                      );
                    })}
                  </dl>
                  <p className="hint">المساحات تقريبية بحجم المربع. نحمي كل مربع غير واضح كأنه مزروع.</p>
                  {p.observations.length > 0 && <ul className="plain">{p.observations.map((o, i) => <li key={i}>{o}</li>)}</ul>}
                  <Field label="جهة الطريق" hint="حددناها من الصورة، وسيكون المدخل عليها.">
                    {(id, d) => (
                      <select id={id} aria-describedby={d} disabled={locked} value={p.farm.roadSide} onChange={(e) => edit({ roadSide: e.target.value as FarmDraft["roadSide"] })}>
                        {ROAD_SIDES.map((s) => <option key={s} value={s}>{SIDE_LABEL[s]}</option>)}
                      </select>
                    )}
                  </Field>
                  {notReady && <p className="note">{notReady}</p>}
                  <button type="button" className="btn small" disabled={locked} onClick={() => { if (window.confirm("سيُستبدل التحليل الحالي وتصحيحاتك وكل ما بُني عليه. هل تريد المتابعة؟")) analyze(); }}>أعد التحليل</button>
                </div>
              </div>
            )}
          </section>
        )}

        {step === 2 && farm && grid && (
          <section>
            {heading("التوزيع المقترح", "ثلاثة تصاميم بطرقها ومرافقها، مع سبب كل قرار.")}
            {busy.plan ? (
              <Working title="يدرس الذكاء الاصطناعي المخطط" note="قد يستغرق هذا بضع دقائق. أبقِ الصفحة مفتوحة." />
            ) : errors.plan ? (
              <Failure title="فشل توليد التوزيع" message={errors.plan} onRetry={makePlan} />
            ) : !option ? (
              <div className="card start">
                <p>نخطط الطرق والمرافق على {area(countKind(p.terrain!, "B") + countKind(p.terrain!, "R"))} م² من الأرض الفارغة والطرق القائمة، وقد نقترح نقل مربعات محدودة من المزروع.</p>
                <button type="button" className="btn primary" onClick={makePlan}>اقترح التوزيع</button>
              </div>
            ) : null}
            {option && !busy.plan && (
              <>
                {tierTabs}
                <div className="two">
                  <div className="card">
                    <PlanSvg grid={grid} terrain={p.terrain!} photo={p.photo!} roadSide={farm.roadSide} option={option} selected={selected} onSelect={setSelected} />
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
                    {option.relocations.some((r) => r.status !== "rejected") && (
                      <div className="moves">
                        <h2>مربعات نقترح نقلها</h2>
                        <p className="hint">تبقى المساحة المزروعة كما هي. استشر مختصاً زراعياً في إمكانية النقل وموسمه، وألغِ ما لا يناسبك.</p>
                        <ul>
                          {option.relocations.map((r, i) => r.status !== "rejected" && (
                            <li key={i}>
                              <label>
                                <input
                                  type="checkbox"
                                  checked={r.status === "moved"}
                                  onChange={(e) => {
                                    const list = p.declined[p.tier];
                                    update({ declined: { ...p.declined, [p.tier]: e.target.checked ? list.filter((n) => n !== i) : [...list, i] } });
                                    setSelected(null);
                                  }}
                                />
                                <span>
                                  <strong>{r.label}</strong>
                                  <small>{area(r.w * r.h)} م²</small>
                                  <span className="why">{r.reason}</span>
                                </span>
                              </label>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                    <h2>الطرق والمرافق</h2>
                    <ol className="reasons">
                      {option.accepted.map((e, i) => e.type !== "garden" && (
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
                      {beds > 0 && (
                        <li>
                          <div className="bed">
                            <b style={{ background: TYPE_COLOR.garden }} />
                            <span>
                              <strong>أحواض ورد بين المرافق</strong>
                              <small>{num(beds)} م²، وهي ضمن التكلفة</small>
                              <span className="why">تملأ الفراغات وأطراف المباني، ليصبح المكان متصلاً. لا نضع حوضاً ملاصقاً للمزروع.</span>
                            </span>
                          </div>
                        </li>
                      )}
                    </ol>
                    {option.rejected.length + badMoves.length > 0 && (
                      <details className="rejected" open>
                        <summary>اقتراحات استبعدناها ({num(option.rejected.length + badMoves.length)})</summary>
                        <ul>
                          {badMoves.map((r, i) => <li key={`m${i}`}><strong>نقل {r.label}</strong>: {r.problems.join("، ")}</li>)}
                          {option.rejected.map((r, i) => <li key={i}><strong>{r.element.label}</strong>: {r.problems.join("، ")}</li>)}
                        </ul>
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
            {heading("بعد التطوير", "المخطط الذي اخترته فوق صورة مزرعتك. ويمكنك توليد صورة تخيلية لشكلها بعد التنفيذ.")}
            {tierTabs}
            <div className="card">
              {p.photo && grid && <PlanPicture photo={p.photo} option={option} grid={grid} />}
            </div>
            <div className="card">
              <h2>صورة تخيلية بعد التطوير</h2>
              {busy.image ? (
                <Working title="يرسم الذكاء الاصطناعي الصورة" note="قد يستغرق هذا دقيقتين أو أكثر. أبقِ الصفحة مفتوحة." />
              ) : (
                <>
                  {errors.image && <Failure title="فشل توليد الصورة" message={errors.image} onRetry={makeImage} />}
                  {p.photo && p.image && (
                    <>
                      <BeforeAfter photo={p.photo} after={p.image.dataUrl} alt="المزرعة بعد التطوير، صورة تخيلية" />
                      {stale(p.image.design)}
                      <p className="note">
                        هذه صورة تخيلية. غيّرنا فقط المربعات التي يمسها التصميم، وأبقينا بقية المزرعة من صورتك الأصلية.
                      </p>
                      <a className="btn" href={p.image.dataUrl} download="rayyah-after.jpg">تنزيل الصورة</a>
                    </>
                  )}
                  {!p.image && !errors.image && <p>يرسم الذكاء الاصطناعي المرافق في أماكنها، وتبقى بقية المزرعة من صورتك. ستُرسل صورتك والمخطط إلى OpenAI. لكل زائر صورتان، وللموقع 20 صورة في اليوم.</p>}
                  {!errors.image && left !== 0 && (
                    <button type="button" className={p.image ? "btn" : "btn primary"} onClick={makeImage}>
                      {p.image ? "ولّد صورة أخرى" : "ولّد الصورة"}
                    </button>
                  )}
                  {left !== null && <p className="hint">{left ? "بقيت لك صورة واحدة." : "استخدمت صورتيك المتاحتين."}</p>}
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
                const e = estimate(o.accepted, grid, p.assumptions, o.movedCells);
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
            {heading("عرّف الناس بمزرعتك", "تقويم محاصيلك وخطة لكل موسم، ثم وصف ومنشور وصفحة حجز تجريبية.")}
            <div className="card">
              <h2>تقويم مواسمك</h2>
              <p className="note">المواعيد تقريبية، وتختلف بالارتفاع والصنف والطقس. صحّحها من خبرتك قبل أن تعلن عنها.</p>
              <CropCalendar crops={farm!.crops} own={p.harvest} onChange={(harvest) => update({ harvest })} />
            </div>
            <div className="card">
              <h2>خطة التسويق لكل موسم</h2>
              {busy.seasons ? (
                <Working title="يقترح الذكاء الاصطناعي خطة المواسم" note="قد يستغرق هذا دقيقة." />
              ) : errors.seasons ? (
                <Failure title="فشل اقتراح خطة المواسم" message={errors.seasons} onRetry={makeSeasons} />
              ) : !p.seasonPlans ? (
                <>
                  <p>لكل موسم: العميل المستهدف، وطريقة جذبه، وتجربة ريفية تناسب ما يُحصد فيه.</p>
                  <button type="button" className="btn primary" onClick={makeSeasons}>اقترح خطة المواسم</button>
                </>
              ) : (
                <>
                  <p className="note">اقتراح من الذكاء الاصطناعي بناءً على محاصيلك وتقويمها، وليس بيانات سوق.</p>
                  {p.seasonPlans.basis !== seasonBasis(p) && <p className="note">غيّرت المحاصيل أو مواعيدها أو وصف المكان بعد هذه الخطة. أعد اقتراحها لتطابقها.</p>}
                  {p.seasonPlans.unsupported.length > 0 && <p className="note">وردت في الخطة أرقام لم تدخلها: {p.seasonPlans.unsupported.join("، ")}. راجعها.</p>}
                  <SeasonTabs
                    plans={p.seasonPlans.plans}
                    crops={farm!.crops}
                    own={p.harvest}
                    onWrite={busy.content ? undefined : (season: YearSeason) => {
                      update({ season });
                      makeContent(season);
                      requestAnimationFrame(() => document.getElementById("texts")?.scrollIntoView({ block: "start" }));
                    }}
                  />
                  <button type="button" className="btn" onClick={makeSeasons}>اقترح خطة أخرى</button>
                </>
              )}
            </div>
            <h2 id="texts">نصوص موسم تختاره</h2>
            {tierTabs}
            <div className="card">
              <Field label="موسم الزيارة" hint="الموسم الذي تفكر في استقبال الزوار فيه.">
                {(id, d) => (
                  <select id={id} aria-describedby={d} disabled={busy.content} value={p.season} onChange={(e) => update({ season: e.target.value as Season })}>
                    {SEASONS.map((s) => <option key={s} value={s}>{SEASON_LABEL[s]}</option>)}
                  </select>
                )}
              </Field>
              <Field label="وصف المكان (اختياري)" hint="مثل: مدرجات على سفح جبل، هادئة، قريبة من طريق رئيسي. لا نفترض ما لم تكتبه.">
                {(id, d) => <textarea id={id} aria-describedby={d} rows={3} maxLength={MAX_PLACE} disabled={busy.content} value={p.place} onChange={(e) => update({ place: e.target.value })} />}
              </Field>
            </div>
            {busy.content ? (
              <Working title="يكتب الذكاء الاصطناعي النصوص" note="قد يستغرق هذا دقيقة." />
            ) : errors.content ? (
              <Failure title="فشل توليد النصوص" message={errors.content} onRetry={() => makeContent()} />
            ) : !p.content ? (
              <div className="card start">
                <p>نقترح أولاً الزوار الأنسب لمزرعتك، ثم نكتب لهم. نعتمد على بياناتك فقط، دون إحصائيات أو شركاء أو وعود.</p>
                <button type="button" className="btn primary" onClick={() => makeContent()}>اكتب النصوص</button>
              </div>
            ) : null}
            {p.content && !busy.content && (
              <>
                {stale(p.content.design)}
                {p.content.unsupported.length > 0 && <p className="note">وردت في النص أرقام لم تدخلها: {p.content.unsupported.join("، ")}. راجعها أو احذفها قبل النشر.</p>}
                {p.content.season !== undefined && (p.content.season !== p.season || p.content.place !== p.place) && <p className="note">غيّرت الموسم أو وصف المكان بعد كتابة هذه النصوص. أعد الكتابة لتحديثها.</p>}
                {p.content.data.audience && (
                  <section className="card audience">
                    <h2>الزائر المستهدف</h2>
                    <p className="note">اقتراح من الذكاء الاصطناعي بناءً على المحصول والموسم ووصف المكان، وليس بيانات سوق. تحقق منه بسؤال زوار محتملين.</p>
                    <ol>
                      {p.content.data.audience.map((a, i) => (
                        <li key={i}>
                          <h3>{a.name}{i === 0 && <span className="best">الأنسب، وله كُتبت النصوص</span>}</h3>
                          <dl>
                            <dt>من هو</dt><dd>{a.who}</dd>
                            <dt>احتياجه</dt><dd>{a.need}</dd>
                            <dt>ما قد يجذبه</dt><dd>{a.appeal}</dd>
                            <dt>لماذا اقترحناه</dt><dd>{a.basis}</dd>
                          </dl>
                        </li>
                      ))}
                    </ol>
                  </section>
                )}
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
                <button type="button" className="btn" onClick={() => makeContent()}>أعد الكتابة</button>
              </>
            )}
          </section>
        )}
      </main>

      <footer className="foot">
        <div>
          {step > 0 && <button type="button" className="btn" disabled={locked} onClick={() => go(step - 1)}>السابق</button>}
          {step < 5 && (
            <button
              type="button"
              className="btn primary next"
              disabled={(step === 1 && (!!notReady || locked)) || (step === 2 && (!option || locked))}
              onClick={() => {
                if (step === 0 && !farm) {
                  setShowErrors(true);
                  requestAnimationFrame(() => document.querySelector<HTMLElement>("[aria-invalid=true]")?.focus());
                } else {
                  go(step + 1);
                  if (step === 0 && !p.terrain && !errors.terrain) analyze();
                }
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
