"use client";
/* eslint-disable @next/next/no-img-element */
import { useState } from "react";
import type { Photo } from "@/lib/project";

export default function BeforeAfter({ photo, after, alt, start = 50, imagined, srcSets }: { photo: Pick<Photo, "dataUrl" | "width" | "height">; after: string; alt: string; start?: number; /** Shows the «صورة تخيلية» tag on the picture itself. */ imagined?: boolean; srcSets?: { before: string; after: string; sizes: string } }) {
  const [at, setAt] = useState(start);
  return (
    <div className="compare" dir="ltr" style={{ aspectRatio: photo.width / photo.height }}>
      <img src={after} srcSet={srcSets?.after} sizes={srcSets?.sizes} alt={alt} />
      <img src={photo.dataUrl} srcSet={srcSets?.before} sizes={srcSets?.sizes} alt="المزرعة قبل التطوير" style={{ clipPath: `inset(0 ${100 - at}% 0 0)` }} />
      <span className="divider" style={{ left: `${at}%` }} />
      <span className="tag start">قبل</span>
      <span className="tag end">بعد</span>
      {imagined && <span className="tag made">صورة تخيلية</span>}
      <input type="range" min={0} max={100} value={at} onChange={(e) => setAt(Number(e.target.value))} aria-label="المقارنة بين قبل وبعد" />
    </div>
  );
}
