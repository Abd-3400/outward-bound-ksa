// Farm geometry and layout rules. Shared by the server (which filters what the
// model returns) and the browser (which filters again before drawing).

export const ELEMENT_TYPES = ["entrance", "parking", "path", "seating", "cafe", "restroom"] as const;
export type ElementType = (typeof ELEMENT_TYPES)[number];

export const TYPE_LABEL: Record<ElementType, string> = {
  entrance: "مدخل",
  parking: "مواقف",
  path: "ممر",
  seating: "جلسات",
  cafe: "مقهى",
  restroom: "دورات مياه",
};

export const TIERS = ["economy", "balanced", "full"] as const;
export type Tier = (typeof TIERS)[number];
export const TIER_LABEL: Record<Tier, string> = { economy: "اقتصادي", balanced: "متوازن", full: "متكامل" };

export const ROAD_SIDES = ["top", "bottom", "right", "left"] as const;
export type RoadSide = (typeof ROAD_SIDES)[number];
export const SIDE_LABEL: Record<RoadSide, string> = { top: "أعلى المخطط", bottom: "أسفل المخطط", right: "يمين المخطط", left: "يسار المخطط" };

export const LIMITS = { minSide: 10, maxSide: 2000, maxAspect: 4, minBudget: 1000, maxBudget: 100_000_000, minFreeCells: 12 };

export interface Grid {
  cols: number;
  rows: number;
  cellW: number;
  cellH: number;
}

/** One string per row, one character per cell; "1" means protected. */
export type Mask = string[];

// What each cell of the drone photo shows, one letter per cell.
export const KINDS = ["P", "B", "R", "S", "O", "U"] as const;
export type Kind = (typeof KINDS)[number];
export type Terrain = string[];
export const KIND_LABEL: Record<Kind, string> = { P: "مزروع", B: "أرض فارغة", R: "طريق قائم", S: "مبنى أو خزان", O: "خارج المزرعة", U: "غير واضح" };

/** Share of the planted cells a design may propose to move. */
export const MAX_MOVED = 0.15;

/** Move one planted block to bare ground of the same size. */
export interface Relocation {
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  toX: number;
  toY: number;
  reason: string;
}

/** An option exactly as the model proposed it, before any rule is applied. */
export interface RawOption {
  tier: Tier;
  summary: string;
  relocations: Relocation[];
  elements: PlanElement[];
}

export interface CheckedRelocation extends Relocation {
  status: "moved" | "declined" | "rejected";
  problems: string[];
}

export interface PlanElement {
  type: ElementType;
  label: string;
  x: number;
  y: number;
  w: number;
  h: number;
  builtAreaM2: number;
  reason: string;
}

export interface Rejected {
  element: PlanElement;
  problems: string[];
}

export interface CheckedLayout {
  accepted: PlanElement[];
  rejected: Rejected[];
  /** Problems with the layout as a whole: missing facilities, broken access. */
  warnings: string[];
}

export interface PlanOption extends CheckedLayout {
  tier: Tier;
  summary: string;
  relocations: CheckedRelocation[];
  movedCells: number;
  /** Protected cells once the accepted moves are done. */
  mask: Mask;
}

const MAX_COLS = 24;
const MAX_ROWS = 24;

// The same photo must give the same grid at any scale, so rounding noise on an
// exact half may not tip it either way.
const round = (n: number) => Math.round(n - 1e-6);

/** Divide the farm into near-square cells that exactly cover its dimensions. */
export function makeGrid(widthM: number, lengthM: number): Grid {
  const cell = Math.max(widthM / MAX_COLS, lengthM / MAX_ROWS);
  const cols = Math.min(MAX_COLS, Math.max(4, round(widthM / cell)));
  const rows = Math.min(MAX_ROWS, Math.max(4, round(lengthM / cell)));
  return { cols, rows, cellW: widthM / cols, cellH: lengthM / rows };
}

export const isProtected = (mask: Mask, x: number, y: number) => mask[y]?.[x] === "1";

export function setCells(mask: Mask, cells: [number, number][], on: boolean): Mask {
  const rows = mask.map((r) => r.split(""));
  for (const [x, y] of cells) if (rows[y]?.[x] !== undefined) rows[y][x] = on ? "1" : "0";
  return rows.map((r) => r.join(""));
}

export function terrainFits(t: Terrain, grid: { cols: number; rows: number }) {
  return t.length === grid.rows && t.every((r) => r.length === grid.cols && /^[PBRSOU]+$/.test(r));
}

export function setKind(t: Terrain, cells: [number, number][], kind: Kind): Terrain {
  const rows = t.map((r) => r.split(""));
  for (const [x, y] of cells) if (rows[y]?.[x] !== undefined) rows[y][x] = kind;
  return rows.map((r) => r.join(""));
}

export const countKind = (t: Terrain, kind: Kind) => t.reduce((n, row) => n + row.split(kind).length - 1, 0);

/** Only bare ground and existing roads are open. Anything unclear is protected. */
export const protectedMask = (t: Terrain): Mask => t.map((r) => r.replace(/[PSOU]/g, "1").replace(/[BR]/g, "0"));

export function cellsOf(e: { x: number; y: number; w: number; h: number }): [number, number][] {
  const out: [number, number][] = [];
  for (let y = e.y; y < e.y + e.h; y++) for (let x = e.x; x < e.x + e.w; x++) out.push([x, y]);
  return out;
}

const key = (x: number, y: number) => `${x},${y}`;

/**
 * On the farm's boundary facing the road. A public road in the photo is read as
 * "outside", so the boundary is the first cell after those, not the photo's edge.
 */
function onRoadEdge(x: number, y: number, grid: Grid, side: RoadSide, t?: Terrain) {
  const [dx, dy] = { top: [0, -1], bottom: [0, 1], left: [-1, 0], right: [1, 0] }[side];
  if (t?.[y]?.[x] === "O") return false;
  for (let cx = x + dx, cy = y + dy; cx >= 0 && cy >= 0 && cx < grid.cols && cy < grid.rows; cx += dx, cy += dy) if (t?.[cy][cx] !== "O") return false;
  return true;
}

export function checkFarmReady(t: Terrain, grid: Grid, side: RoadSide): string | null {
  if (countKind(t, "P") === 0) return "لم يظهر في التحليل أي جزء مزروع. صحّح التحليل أو جرّب صورة أوضح.";
  if (countKind(t, "B") + countKind(t, "R") < LIMITS.minFreeCells) return "الأرض الفارغة في الصورة أقل من أن تتسع للمرافق.";
  const edge = cellsOf({ x: 0, y: 0, w: grid.cols, h: grid.rows }).filter(([x, y]) => onRoadEdge(x, y, grid, side, t));
  if (!edge.some(([x, y]) => "BRP".includes(t[y][x]))) return "لا يوجد مكان للمدخل على جهة الطريق المحددة. اختر جهة أخرى.";
  return null;
}

/** Apply the owner's choices and every rule to one proposed option. */
export function resolveOption(raw: RawOption, t: Terrain, grid: Grid, side: RoadSide, declined: number[] = []): PlanOption {
  let mask = protectedMask(t);
  const planted = countKind(t, "P");
  const used = new Set<string>();
  let movedCells = 0;

  const relocations = raw.relocations.map((r, i): CheckedRelocation => {
    const problems: string[] = [];
    const inside = (x: number, y: number) => x >= 0 && y >= 0 && x + r.w <= grid.cols && y + r.h <= grid.rows;
    if (![r.x, r.y, r.w, r.h, r.toX, r.toY].every(Number.isInteger) || r.w < 1 || r.h < 1 || !inside(r.x, r.y) || !inside(r.toX, r.toY))
      return { ...r, status: "rejected", problems: ["خارج حدود المزرعة"] };
    const from = cellsOf(r);
    const to = cellsOf({ x: r.toX, y: r.toY, w: r.w, h: r.h });
    if (!from.every(([x, y]) => t[y][x] === "P")) problems.push("المربع المراد نقله ليس مزروعاً بالكامل");
    if (!to.every(([x, y]) => t[y][x] === "B")) problems.push("الموقع الجديد ليس أرضاً فارغة بالكامل");
    if ([...from, ...to].some(([x, y]) => used.has(key(x, y)))) problems.push("متداخل مع نقل آخر");
    if (!problems.length && movedCells + from.length > planted * MAX_MOVED) problems.push(`يتجاوز حد النقل، وهو ${MAX_MOVED * 100}% من المزروع`);
    if (problems.length) return { ...r, status: "rejected", problems };
    if (declined.includes(i)) return { ...r, status: "declined", problems };
    [...from, ...to].forEach(([x, y]) => used.add(key(x, y)));
    movedCells += from.length;
    mask = setCells(setCells(mask, from, false), to, true);
    return { ...r, status: "moved", problems };
  });

  return { tier: raw.tier, summary: raw.summary, relocations, movedCells, mask, ...checkLayout(raw.elements, grid, mask, side, t) };
}

/**
 * Keep only the elements that obey the rules. An element touching even one
 * protected cell is rejected outright, never trimmed.
 */
export function checkLayout(elements: PlanElement[], grid: Grid, mask: Mask, side: RoadSide, terrain?: Terrain): CheckedLayout {
  const accepted: PlanElement[] = [];
  const rejected: Rejected[] = [];
  const taken = new Map<string, PlanElement>();

  for (const element of elements) {
    const { x, y, w, h, type } = element;
    const problems: string[] = [];
    const whole = [x, y, w, h].every(Number.isInteger) && w > 0 && h > 0;
    if (!whole || x < 0 || y < 0 || x + w > grid.cols || y + h > grid.rows) {
      rejected.push({ element, problems: ["خارج حدود المزرعة"] });
      continue;
    }
    const cells = cellsOf(element);
    const hits = cells.filter(([cx, cy]) => isProtected(mask, cx, cy)).length;
    if (hits) problems.push(`فوق منطقة محمية (${hits} خلية)`);
    if (["seating", "cafe", "restroom"].includes(type) && cells.some(([cx, cy]) => terrain?.[cy][cx] === "R")) problems.push("يسد طريقاً قائماً");
    if (type !== "path") {
      const other = cells.map(([cx, cy]) => taken.get(key(cx, cy))).find(Boolean);
      if (other) problems.push(`متداخل مع «${other.label}»`);
      const zone = w * h * grid.cellW * grid.cellH;
      if (!(element.builtAreaM2 > 0) || element.builtAreaM2 > zone * 1.01) problems.push("المساحة المبنية لا تتسع لها المنطقة");
    }
    if (type === "entrance" && !cells.some(([cx, cy]) => onRoadEdge(cx, cy, grid, side, terrain))) problems.push("المدخل ليس على جهة الطريق");

    if (problems.length) {
      rejected.push({ element, problems });
    } else {
      accepted.push(element);
      if (type !== "path") for (const [cx, cy] of cells) taken.set(key(cx, cy), element);
    }
  }

  return { accepted, rejected, warnings: layoutWarnings(accepted, terrain) };
}

function layoutWarnings(accepted: PlanElement[], terrain?: Terrain): string[] {
  const warnings: string[] = [];
  const missing = ELEMENT_TYPES.filter((t) => !accepted.some((e) => e.type === t));
  if (missing.length) warnings.push(`عناصر ناقصة: ${missing.map((t) => TYPE_LABEL[t]).join("، ")}`);

  // Walk from the entrance along new paths, parking and existing roads.
  const walkable = new Set<string>();
  terrain?.forEach((row, y) => [...row].forEach((k, x) => k === "R" && walkable.add(key(x, y))));
  for (const e of accepted) if (e.type === "path" || e.type === "entrance" || e.type === "parking") cellsOf(e).forEach(([x, y]) => walkable.add(key(x, y)));
  const near = (x: number, y: number) => [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]] as [number, number][];
  const queue = accepted.filter((e) => e.type === "entrance").flatMap(cellsOf);
  const reached = new Set(queue.map(([x, y]) => key(x, y)));
  for (let i = 0; i < queue.length; i++) {
    for (const [nx, ny] of near(...queue[i])) {
      const k = key(nx, ny);
      if (walkable.has(k) && !reached.has(k)) {
        reached.add(k);
        queue.push([nx, ny]);
      }
    }
  }
  if (reached.size) {
    for (const e of accepted) {
      const linked = cellsOf(e).some(([x, y]) => reached.has(key(x, y)) || near(x, y).some(([nx, ny]) => reached.has(key(nx, ny))));
      if (!linked) warnings.push(`«${e.label}» غير متصل بالمدخل عبر ممر`);
    }
  }
  return warnings;
}
