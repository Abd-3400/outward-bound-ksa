"use client";
/* eslint-disable @next/next/no-img-element */
import { useState } from "react";
import { PlanArt } from "./SamplePlan";

const STEPS = [
  { name: "المزرعة", text: "ارفع صورة درون من الأعلى، واختر محاصيلك وميزانيتك." },
  { name: "التحليل", text: "نميّز المزروع من الفارغ والطرق والمباني، وتصحح ما أخطأنا فيه." },
  { name: "التوزيع", text: "ثلاثة تصاميم للطرق والمرافق خارج المزروع، مع سبب كل قرار." },
  { name: "الصورة", text: "قارن مزرعتك الآن بالمخطط المقترح فوق صورتها." },
  { name: "التكلفة", text: "تكلفة وعائد تقديريان لكل تصميم، بافتراضات تعدّلها بنفسك." },
  { name: "التسويق", text: "تقويم لمحاصيلك وخطة لكل موسم، ثم وصف ومنشور وصفحة حجز تجريبية." },
];

export default function HowSteps() {
  const [at, setAt] = useState(0);
  const step = STEPS[at];
  return (
    <div className="how">
      <ol className="how-nav">
        {STEPS.map((s, i) => (
          <li key={s.name} className={i < at ? "done" : i === at ? "now" : ""}>
            <button type="button" aria-current={i === at ? "step" : undefined} onClick={() => setAt(i)}><i aria-hidden>{i + 1}</i>{s.name}</button>
          </li>
        ))}
      </ol>
      <div className="how-panel">
        <figure className="shot" key={at}>
          {at < 3 ? (
            <PlanArt mode={(["photo", "kinds", "plan"] as const)[at]} />
          ) : at === 3 ? (
            <img src="/img/after.webp" alt="مزرعة مرسومة بعد إضافة ممرات وجلسات ومقهى أمام مدرجات الورد" width={1280} height={960} />
          ) : at === 4 ? (
            <div className="mock cost" role="img" aria-label="رسم لثلاث بطاقات تكلفة: اقتصادي ومتوازن ومتكامل">
              {["اقتصادي", "متوازن", "متكامل"].map((t, i) => <span key={t}><b style={{ height: `${34 + i * 24}%` }} />{t}</span>)}
            </div>
          ) : (
            <div className="mock post" role="img" aria-label="رسم لمنشور تسويقي فيه صورة وأسطر نص">
              <img src="/img/rose.webp" alt="" width={1000} height={750} /><i /><i /><i />
            </div>
          )}
          <figcaption>{at === 4 ? "رسم توضيحي بلا أرقام" : "صورة تخيلية"}</figcaption>
        </figure>
        <div className="how-text" aria-live="polite">
          <p className="count">الخطوة {at + 1} من {STEPS.length}</p>
          <h4>{step.name}</h4>
          <p>{step.text}</p>
          <div className="how-go">
            <button type="button" className="btn" disabled={at === 0} onClick={() => setAt(at - 1)}>السابق</button>
            <button type="button" className="btn" disabled={at === STEPS.length - 1} onClick={() => setAt(at + 1)}>التالي</button>
          </div>
        </div>
      </div>
    </div>
  );
}
