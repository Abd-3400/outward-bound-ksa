/* eslint-disable @next/next/no-img-element */
import { KIND_COLOR, TYPE_COLOR } from "@/lib/colors";
import { TYPE_LABEL, type ElementType } from "@/lib/plan";

// Metres from the top-left corner of the drawn farm (112 by 84).
const PLANTED = [[13, 0, 86, 31.5], [13.5, 33, 22.5, 34]];
const SHAPES: [ElementType, number, number, number, number][] = [
  ["path", 41, 31.8, 53, 2.6], ["path", 57.5, 34, 3, 41], ["path", 60, 47.6, 20, 2.6],
  ["seating", 41.5, 37.7, 7, 4.8], ["seating", 42, 47.7, 7, 4.8], ["seating", 42, 57.2, 7, 4.8], ["seating", 66.5, 37.7, 7, 4.8],
  ["cafe", 70, 53, 8.5, 7.5], ["restroom", 81, 46.8, 4.5, 3.8], ["parking", 30.5, 68.5, 25, 8], ["entrance", 56.5, 74, 7.5, 3],
];
const WHY: Record<ElementType, string> = {
  entrance: "على جهة الطريق القائم",
  parking: "قرب المدخل، فلا تدخل السيارات بين المزروعات",
  path: "يتبع المسار القائم",
  seating: "تطل على الورد من خارجه",
  cafe: "على أرض فارغة قرب المسار",
  restroom: "قريبة من المقهى والجلسات",
};

/** The drawn farm from above, plain, classified, or with a sample plan. */
export function PlanArt({ mode }: { mode: "photo" | "kinds" | "plan" }) {
  return (
    <div className="plan-art">
      <img src="/img/top.webp" alt={mode === "plan" ? "مزرعة مرسومة من الأعلى، وعليها أماكن المرافق المقترحة بالألوان" : mode === "kinds" ? "مزرعة مرسومة من الأعلى، والمزروع مظلل بالأخضر" : "مزرعة مرسومة من الأعلى: مدرجات ورد وبستان وأرض فارغة"} width={1200} height={900} loading="lazy" />
      {mode !== "photo" && (
        <svg viewBox="0 0 112 84" aria-hidden>
          {mode === "kinds" && <rect x="13" y="31.5" width="86" height="45" fill={KIND_COLOR.B} opacity=".5" />}
          {PLANTED.map(([x, y, w, h], i) => <rect key={i} x={x} y={y} width={w} height={h} fill={KIND_COLOR.P} fillOpacity={mode === "kinds" ? 0.55 : 0.22} stroke="#e4f0cf" strokeWidth=".5" strokeDasharray="1.6 1" />)}
          {mode === "plan" && SHAPES.map(([t, x, y, w, h], i) => <rect key={i} x={x} y={y} width={w} height={h} rx=".6" fill={TYPE_COLOR[t]} stroke="#fffdf7" strokeWidth=".4" />)}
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
