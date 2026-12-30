"use client";
import { useEffect, useState } from "react";
import { planPicture } from "@/lib/client";
import { TYPE_COLOR } from "@/lib/colors";
import { ELEMENT_TYPES, TYPE_LABEL, type Grid, type PlanOption } from "@/lib/plan";
import type { Photo } from "@/lib/project";
import BeforeAfter from "./BeforeAfter";
import { Failure } from "./ui";

/** Before and after without an image model: the plan coloured over the photo. */
export default function PlanPicture({ photo, option, grid }: { photo: Photo; option: PlanOption; grid: Grid }) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    setFailed(false);
    planPicture(photo, option, grid).then((u) => live && setUrl(u), () => live && setFailed(true));
    return () => void (live = false);
  }, [photo, option, grid, attempt]);

  if (failed) return <Failure title="تعذّر رسم المخطط" message="لم يستطع المتصفح رسم المخطط فوق الصورة." onRetry={() => setAttempt((n) => n + 1)} />;
  if (!url) return null;
  const types = ELEMENT_TYPES.filter((t) => option.accepted.some((e) => e.type === t));
  const moves = option.relocations.some((r) => r.status === "moved");
  return (
    <>
      <BeforeAfter photo={photo} after={url} alt="المخطط مرسوماً فوق صورة المزرعة" start={4} />
      <div className="legend">
        {types.map((t) => <span key={t}><i style={{ background: TYPE_COLOR[t] }} /> {TYPE_LABEL[t]}</span>)}
        {moves && <span><i style={{ background: "#3c9632" }} /> الموقع الجديد للمزروعات</span>}
        {moves && <span><i className="dashed" /> موقعها السابق</span>}
      </div>
      <p className="note">هذا رسم توضيحي يبيّن مواقع المرافق وأحجامها التقريبية. ليس صورة لشكل المزرعة بعد التنفيذ.</p>
      <a className="btn" href={url} download="rayyah-plan.jpg">تنزيل الرسم</a>
    </>
  );
}
