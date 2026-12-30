"use client";
import { isProtected, TYPE_LABEL, type ElementType, type Grid, type Mask, type PlanElement, type RoadSide } from "@/lib/plan";
import { num } from "@/lib/text";

export const TYPE_COLOR: Record<ElementType, string> = {
  entrance: "#7d2445",
  parking: "#8d8668",
  path: "#e5cf9f",
  seating: "#e3a0b5",
  cafe: "#b63f68",
  restroom: "#5c7f80",
};

interface Props {
  grid: Grid;
  mask: Mask;
  roadSide: RoadSide;
  elements: PlanElement[];
  selected: number | null;
  onSelect: (i: number | null) => void;
}

/** Drawn in metres, so shapes keep the farm's true proportions. */
export default function PlanSvg({ grid, mask, roadSide, elements, selected, onSelect }: Props) {
  const { cols, rows, cellW, cellH } = grid;
  const W = cols * cellW;
  const H = rows * cellH;
  const u = Math.min(cellW, cellH);
  const order = elements.map((e, i) => ({ e, i })).sort((a, b) => Number(b.e.type === "path") - Number(a.e.type === "path"));
  const bar = [1, 2, 5, 10, 20, 50, 100, 200, 500].filter((m) => m <= W / 3).pop() ?? 1;

  return (
    <div className={`plot road-${roadSide}`}>
      <svg viewBox={`0 0 ${W} ${H}`} className="plan" style={{ aspectRatio: W / H, maxWidth: `min(100%, calc(75vh * ${W / H}))` }} role="img" aria-label={`مخطط المزرعة وفيه ${num(elements.length)} عنصراً، وتفاصيلها في القائمة التالية`}>
        <rect width={W} height={H} fill="#f4ecd8" />
        {mask.map((row, y) =>
          [...row].map(
            (_, x) =>
              isProtected(mask, x, y) && (
                <g key={`${x},${y}`} transform={`translate(${x * cellW} ${y * cellH})`}>
                  <rect width={cellW * 1.01} height={cellH * 1.01} fill="#7b8a4b" />
                  <circle cx={cellW / 2} cy={cellH / 2} r={u * 0.3} fill="#4c5a2c" />
                </g>
              ),
          ),
        )}
        {order.map(({ e, i }) => {
          const [x, y, w, h] = [e.x * cellW, e.y * cellH, e.w * cellW, e.h * cellH];
          const path = e.type === "path";
          const pad = path ? 0 : u * 0.07;
          return (
            <g key={i} onClick={() => onSelect(selected === i ? null : i)} className="element">
              <rect x={x + pad} y={y + pad} width={w - pad * 2} height={h - pad * 2} rx={path ? 0 : u * 0.18} fill={TYPE_COLOR[e.type]} stroke={selected === i ? "#2b3318" : "none"} strokeWidth={u * 0.16} />
              {!path && (
                <>
                  <circle cx={x + w / 2} cy={y + h / 2} r={u * 0.38} fill="#fffdf7" />
                  <text x={x + w / 2} y={y + h / 2} fontSize={u * 0.5} textAnchor="middle" dominantBaseline="central" fill="#2b3318" fontWeight={600}>
                    {i + 1}
                  </text>
                </>
              )}
            </g>
          );
        })}
      </svg>
      <span className="road">الطريق</span>
      <div className="legend">
        <span>
          <i style={{ background: "#4c5a2c" }} /> محمي
        </span>
        <span>
          <i style={{ background: TYPE_COLOR.path }} /> {TYPE_LABEL.path}
        </span>
        <span className="scale">
          <b style={{ width: `${(bar / W) * 100}%` }} /> {num(bar)} م
        </span>
      </div>
    </div>
  );
}
