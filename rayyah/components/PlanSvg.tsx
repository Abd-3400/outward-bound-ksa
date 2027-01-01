"use client";
import { KIND_COLOR, TYPE_COLOR } from "@/lib/colors";
import { TYPE_LABEL, type Grid, type PlanElement, type PlanOption, type RoadSide, type Terrain } from "@/lib/plan";
import type { Photo } from "@/lib/project";
import { num } from "@/lib/text";

interface Props {
  grid: Grid;
  terrain: Terrain;
  photo: Photo;
  roadSide: RoadSide;
  option: PlanOption;
  selected: number | null;
  onSelect: (i: number | null) => void;
}

/** Beds and paths lie under the facilities. */
const layer = (e: PlanElement) => (e.type === "garden" ? 2 : e.type === "path" ? 1 : 0);

/** The design over the drone photo, drawn in metres. */
export default function PlanSvg({ grid, terrain, photo, roadSide, option, selected, onSelect }: Props) {
  const { cols, rows, cellW, cellH } = grid;
  const W = cols * cellW;
  const H = rows * cellH;
  const u = Math.min(cellW, cellH);
  const order = option.accepted.map((e, i) => ({ e, i })).sort((a, b) => layer(b.e) - layer(a.e));
  const moves = option.relocations.filter((r) => r.status === "moved");
  const bar = [1, 2, 5, 10, 20, 50, 100, 200, 500].filter((m) => m <= W / 3).pop() ?? 1;

  return (
    <div className={`plot road-${roadSide}`}>
      <svg viewBox={`0 0 ${W} ${H}`} style={{ aspectRatio: W / H, maxWidth: `min(100%, calc(75vh * ${W / H}))` }} role="img" aria-label={`مخطط المزرعة وفيه ${num(option.accepted.length)} عنصراً و${num(moves.length)} مربعات منقولة، وتفاصيلها في القائمة التالية`}>
        <defs>
          <marker id="tip" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="4" markerHeight="4" orient="auto">
            <path d="M0 0 10 5 0 10Z" fill="#fff" />
          </marker>
        </defs>
        <image href={photo.dataUrl} width={W} height={H} preserveAspectRatio="none" />
        <rect width={W} height={H} fill="#fbf6ea" opacity={0.28} />
        {terrain.map((row, y) => [...row].map((k, x) => k === "P" && <rect key={`${x},${y}`} x={x * cellW} y={y * cellH} width={cellW} height={cellH} fill={KIND_COLOR.P} opacity={0.42} />))}
        {moves.map((r, i) => {
          const [w, h] = [r.w * cellW, r.h * cellH];
          return (
            <g key={i}>
              <rect x={r.x * cellW} y={r.y * cellH} width={w} height={h} fill="#e9dcbd" opacity={0.85} />
              <rect x={r.x * cellW} y={r.y * cellH} width={w} height={h} fill="none" stroke="#fff" strokeWidth={u * 0.12} strokeDasharray={`${u * 0.35} ${u * 0.22}`} />
              <rect x={r.toX * cellW} y={r.toY * cellH} width={w} height={h} fill={KIND_COLOR.P} stroke="#fff" strokeWidth={u * 0.12} />
            </g>
          );
        })}
        {order.map(({ e, i }) => {
          const [x, y, w, h] = [e.x * cellW, e.y * cellH, e.w * cellW, e.h * cellH];
          const ground = e.type === "path" || e.type === "garden";
          return (
            <g key={i} onClick={() => onSelect(selected === i ? null : i)} className="element">
              <rect x={x} y={y} width={w} height={h} fill={TYPE_COLOR[e.type]} stroke={selected === i ? "#2b3318" : ground ? TYPE_COLOR[e.type] : "#fffdf7"} strokeWidth={selected === i ? u * 0.16 : u * 0.07} />
              {!ground && (
                <>
                  <circle cx={x + w / 2} cy={y + h / 2} r={u * 0.4} fill="#fffdf7" />
                  <text x={x + w / 2} y={y + h / 2} fontSize={u * 0.52} textAnchor="middle" dominantBaseline="central" fill="#2b3318" fontWeight={600}>
                    {i + 1}
                  </text>
                </>
              )}
            </g>
          );
        })}
        {moves.map((r, i) => (
          <line key={i} x1={(r.x + r.w / 2) * cellW} y1={(r.y + r.h / 2) * cellH} x2={(r.toX + r.w / 2) * cellW} y2={(r.toY + r.h / 2) * cellH} stroke="#fff" strokeWidth={u * 0.16} markerEnd="url(#tip)" pointerEvents="none" />
        ))}
      </svg>
      <span className="road">الطريق</span>
      <div className="legend">
        <span>
          <i style={{ background: KIND_COLOR.P }} /> مزروع
        </span>
        <span>
          <i style={{ background: TYPE_COLOR.path }} /> {TYPE_LABEL.path}
        </span>
        {option.accepted.some((e) => e.type === "garden") && (
          <span>
            <i style={{ background: TYPE_COLOR.garden }} /> {TYPE_LABEL.garden}
          </span>
        )}
        {moves.length > 0 && (
          <span>
            <i className="dashed" /> مربع منقول
          </span>
        )}
        <span className="scale">
          <b style={{ width: `${(bar / W) * 100}%` }} /> {num(bar)} م
        </span>
      </div>
    </div>
  );
}
