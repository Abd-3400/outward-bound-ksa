/* eslint-disable @next/next/no-img-element */
import { KIND_COLOR, TYPE_COLOR } from "@/lib/colors";
import { TYPE_LABEL, type ElementType } from "@/lib/plan";
import { EMPTY, HOUSE, PATH_WIDTH, PLANTED, ROAD, SHAPES, type Point } from "@/lib/sample";

const WHY: Record<ElementType, string> = {
  entrance: "على جهة الطريق القائم",
  parking: "قرب المدخل، فلا تدخل السيارات بين المزروعات",
  path: "يتبع المسار الترابي القائم حتى البيت",
  seating: "تطل على الورد من خارجه",
  cafe: "على أرض فارغة قرب المسار",
  restroom: "قريبة من المقهى والجلسات",
  garden: "تملأ ما بين المرافق، بعيداً عن الزرع",
};
const ALT = {
  photo: "مزرعة تخيلية من الأعلى: مدرجات ورد وبستان وبيت حجري، وأرض فارغة بين المسار الترابي والطريق",
  kinds: "المزرعة من الأعلى، والمزروع مظلل بالأخضر والأرض الفارغة بالرملي",
  plan: "المزرعة من الأعلى، والمرافق المقترحة ملونة على الأرض الفارغة بين المسار الترابي والطريق",
};
const pts = (p: Point[]) => p.map((q) => q.join()).join(" ");

/** The sample farm from above, plain, classified, or with a sample plan. */
export function PlanArt({ mode }: { mode: keyof typeof ALT }) {
  const kinds = mode === "kinds";
  return (
    <div className="plan-art">
      <img src="/img/top-1400.webp" srcSet="/img/top-800.webp 800w, /img/top-1400.webp 1400w" sizes="(max-width: 899px) 100vw, 620px" alt={ALT[mode]} width={1400} height={1050} loading="lazy" />
      {mode !== "photo" && (
        <svg viewBox="0 0 200 150" aria-hidden>
          {kinds && <><polygon points={pts(EMPTY)} fill={KIND_COLOR.B} opacity=".55" /><polygon points={pts(ROAD)} fill={KIND_COLOR.R} opacity=".65" /><polygon points={pts(HOUSE)} fill={KIND_COLOR.S} opacity=".6" /></>}
          {PLANTED.map((p, i) => <polygon key={i} points={pts(p)} fill={KIND_COLOR.P} fillOpacity={kinds ? 0.5 : 0.28} stroke="#e4f0cf" strokeWidth=".8" strokeDasharray="2.6 1.6" />)}
          {mode === "plan" && SHAPES.map(({ type, points }, i) => type === "path" ? (
            <g key={i} fill="none" strokeLinejoin="round" strokeLinecap="round"><polyline points={pts(points)} stroke="#fffdf7" strokeWidth={PATH_WIDTH + 1} /><polyline points={pts(points)} stroke={TYPE_COLOR.path} strokeWidth={PATH_WIDTH} /></g>
          ) : (
            <polygon key={i} points={pts(points)} fill={TYPE_COLOR[type]} stroke="#fffdf7" strokeWidth=".7" strokeLinejoin="round" />
          ))}
        </svg>
      )}
    </div>
  );
}

export default function SamplePlan() {
  return (
    <div className="sample-plan">
      <figure className="shot">
        <PlanArt mode="plan" />
        <figcaption>صورة تخيلية ومخطط مبدئي</figcaption>
      </figure>
      <ul className="key" aria-label="مفتاح المخطط">
        <li><i style={{ background: KIND_COLOR.P }} /><span><strong>مزروع محمي</strong> لا يُبنى فوقه</span></li>
        {(Object.keys(WHY) as ElementType[]).map((t) => <li key={t}><i style={{ background: TYPE_COLOR[t] }} /><span><strong>{TYPE_LABEL[t]}</strong> {WHY[t]}</span></li>)}
      </ul>
    </div>
  );
}
