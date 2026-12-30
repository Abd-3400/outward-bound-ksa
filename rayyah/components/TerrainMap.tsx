"use client";
import { useRef, useState, type PointerEvent } from "react";
import { KIND_COLOR } from "@/lib/colors";
import { KIND_LABEL, KINDS, setKind, type Kind, type RoadSide, type Terrain } from "@/lib/plan";
import type { Photo } from "@/lib/project";

interface Props {
  terrain: Terrain;
  photo: Photo;
  roadSide: RoadSide;
  /** Present only while the owner is correcting the analysis. */
  onChange?: (t: Terrain) => void;
}

/** Every cell on the line between two cells, so fast swipes leave no gaps. */
function line([x0, y0]: number[], [x1, y1]: number[]): [number, number][] {
  const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
  return Array.from({ length: n + 1 }, (_, i) => [Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n)]);
}

/** The analysis drawn over the drone photo. */
export default function TerrainMap({ terrain, photo, roadSide, onChange }: Props) {
  const [brush, setBrush] = useState<Kind>("P");
  const last = useRef<[number, number] | null>(null);
  const live = useRef(terrain);
  live.current = terrain;
  const rows = terrain.length;
  const cols = terrain[0].length;
  const aspect = photo.width / photo.height;

  const at = (e: PointerEvent): [number, number] => {
    const r = e.currentTarget.getBoundingClientRect();
    const clamp = (v: number, max: number) => Math.min(max - 1, Math.max(0, Math.floor(v)));
    return [clamp(((e.clientX - r.left) / r.width) * cols, cols), clamp(((e.clientY - r.top) / r.height) * rows, rows)];
  };
  const paint = (cells: [number, number][]) => {
    live.current = setKind(live.current, cells, brush);
    onChange?.(live.current);
  };

  return (
    <>
      {onChange && (
        <div className="brushes" role="group" aria-label="صنف المربع">
          {KINDS.filter((k) => k !== "U").map((k) => (
            <button key={k} type="button" aria-pressed={brush === k} onClick={() => setBrush(k)}>
              <i style={{ background: KIND_COLOR[k] }} />
              {KIND_LABEL[k]}
            </button>
          ))}
        </div>
      )}
      <div className={`plot road-${roadSide}`}>
        <svg
          viewBox={`0 0 ${cols} ${rows}`}
          preserveAspectRatio="none"
          className={onChange ? "terrain editing" : "terrain"}
          style={{ aspectRatio: aspect, maxWidth: `min(100%, calc(max(100dvh - 240px, 300px) * ${aspect}))`, backgroundImage: `url(${photo.dataUrl})` }}
          role="img"
          aria-label="تحليل صورة الدرون، ومساحة كل صنف في القائمة التالية"
          {...(onChange && {
            onPointerDown: (e: PointerEvent<SVGSVGElement>) => {
              if (e.button) return;
              e.currentTarget.setPointerCapture(e.pointerId);
              last.current = at(e);
              paint([last.current]);
            },
            onPointerMove: (e: PointerEvent<SVGSVGElement>) => {
              if (!last.current) return;
              const now = at(e);
              if (now[0] === last.current[0] && now[1] === last.current[1]) return;
              paint(line(last.current, now));
              last.current = now;
            },
            onPointerUp: () => (last.current = null),
            onPointerCancel: () => (last.current = null),
          })}
        >
          {terrain.map((row, y) => [...row].map((k, x) => <rect key={`${x},${y}`} x={x} y={y} width={1} height={1} fill={KIND_COLOR[k as Kind]} />))}
        </svg>
        <span className="road">الطريق</span>
      </div>
    </>
  );
}
