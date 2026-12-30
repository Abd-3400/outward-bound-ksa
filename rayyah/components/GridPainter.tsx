"use client";
import { useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { countProtected, emptyMask, isProtected, setCells, type Mask, type RoadSide } from "@/lib/plan";
import { num } from "@/lib/text";

interface Props {
  mask: Mask;
  onChange: (m: Mask) => void;
  /** Width / height of the drawn area. */
  aspect: number;
  label: string;
  photo?: string;
  roadSide?: RoadSide;
}

/** Every cell on the line between two cells, so fast swipes leave no gaps. */
function line([x0, y0]: number[], [x1, y1]: number[]): [number, number][] {
  const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
  return Array.from({ length: n + 1 }, (_, i) => [Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n)]);
}

export default function GridPainter({ mask, onChange, aspect, label, photo, roadSide }: Props) {
  const [adding, setAdding] = useState(true);
  const [cursor, setCursor] = useState<[number, number]>([0, 0]);
  const [focused, setFocused] = useState(false);
  const last = useRef<[number, number] | null>(null);
  const live = useRef(mask);
  live.current = mask;
  const rows = mask.length;
  const cols = mask[0].length;
  const total = rows * cols;
  const marked = countProtected(mask);

  const at = (e: PointerEvent): [number, number] => {
    const r = e.currentTarget.getBoundingClientRect();
    const clamp = (v: number, max: number) => Math.min(max - 1, Math.max(0, Math.floor(v)));
    return [clamp(((e.clientX - r.left) / r.width) * cols, cols), clamp(((e.clientY - r.top) / r.height) * rows, rows)];
  };
  const paint = (cells: [number, number][]) => {
    live.current = setCells(live.current, cells, adding);
    onChange(live.current);
  };

  const onKeyDown = (e: KeyboardEvent) => {
    const step = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] }[e.key];
    if (step) {
      e.preventDefault();
      setCursor(([x, y]) => [Math.min(cols - 1, Math.max(0, x + step[0])), Math.min(rows - 1, Math.max(0, y + step[1]))]);
    } else if (e.key === " " || e.key === "Enter") {
      e.preventDefault();
      onChange(setCells(mask, [cursor], !isProtected(mask, ...cursor)));
    }
  };

  return (
    <div className="painter">
      <div className="tools">
        <div className="segmented" role="group" aria-label="أداة الرسم">
          <button type="button" aria-pressed={adding} onClick={() => setAdding(true)}>
            تحديد
          </button>
          <button type="button" aria-pressed={!adding} onClick={() => setAdding(false)}>
            مسح
          </button>
        </div>
        <span className="count">محمي {num(Math.round((marked / total) * 100))}%</span>
        <button type="button" className="btn small" disabled={!marked} onClick={() => onChange(emptyMask(cols, rows))}>
          مسح الكل
        </button>
      </div>
      <div className={`plot ${roadSide ? `road-${roadSide}` : ""}`}>
        <svg
          viewBox={`0 0 ${cols} ${rows}`}
          preserveAspectRatio="none"
          style={{ aspectRatio: aspect, maxWidth: `min(100%, calc(max(100dvh - 200px, 300px) * ${aspect}))`, ...(photo && { backgroundImage: `url(${photo})` }) }}
          className={photo ? "grid over-photo" : "grid"}
          tabIndex={0}
          role="application"
          aria-label={`${label}. استخدم الأسهم للتنقل والمسافة للتحديد.`}
          onKeyDown={onKeyDown}
          onFocus={(e) => setFocused(e.currentTarget.matches(":focus-visible"))}
          onBlur={() => setFocused(false)}
          onPointerDown={(e) => {
            if (e.button) return;
            e.currentTarget.setPointerCapture(e.pointerId);
            last.current = at(e);
            setCursor(last.current);
            paint([last.current]);
          }}
          onPointerMove={(e) => {
            if (!last.current) return;
            const now = at(e);
            if (now[0] === last.current[0] && now[1] === last.current[1]) return;
            paint(line(last.current, now));
            last.current = now;
          }}
          onPointerUp={() => (last.current = null)}
          onPointerCancel={() => (last.current = null)}
        >
          {mask.map((row, y) => [...row].map((c, x) => <rect key={`${x},${y}`} x={x} y={y} width={1} height={1} className={c === "1" ? "cell on" : "cell"} />))}
          {focused && <rect x={cursor[0]} y={cursor[1]} width={1} height={1} className="cursor" />}
        </svg>
        {roadSide && <span className="road">الطريق</span>}
      </div>
      <p className="sr" role="status">
        {focused ? `عمود ${cursor[0] + 1}، صف ${cursor[1] + 1}، ${isProtected(mask, ...cursor) ? "محمي" : "غير محمي"}` : ""}
      </p>
    </div>
  );
}
