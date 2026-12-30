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

export const LIMITS = { minSide: 20, maxSide: 2000, maxAspect: 4, minBudget: 1000, maxBudget: 100_000_000, minFreeCells: 12 };

export interface Grid {
  cols: number;
  rows: number;
  cellW: number;
  cellH: number;
}

/** One string per row, one character per cell; "1" means protected. */
export type Mask = string[];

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
}

const MAX_COLS = 16;
const MAX_ROWS = 24;

/** Divide the farm into near-square cells that exactly cover its dimensions. */
export function makeGrid(widthM: number, lengthM: number): Grid {
  const cell = Math.max(widthM / MAX_COLS, lengthM / MAX_ROWS);
  const cols = Math.min(MAX_COLS, Math.max(4, Math.round(widthM / cell)));
  const rows = Math.min(MAX_ROWS, Math.max(4, Math.round(lengthM / cell)));
  return { cols, rows, cellW: widthM / cols, cellH: lengthM / rows };
}

export const emptyMask = (cols: number, rows: number): Mask => Array.from({ length: rows }, () => "0".repeat(cols));
export const countProtected = (mask: Mask) => mask.reduce((n, row) => n + row.split("1").length - 1, 0);
export const isProtected = (mask: Mask, x: number, y: number) => mask[y]?.[x] === "1";

export function setCells(mask: Mask, cells: [number, number][], on: boolean): Mask {
  const rows = mask.map((r) => r.split(""));
  for (const [x, y] of cells) if (rows[y]?.[x] !== undefined) rows[y][x] = on ? "1" : "0";
  return rows.map((r) => r.join(""));
}

export function maskFits(mask: Mask, grid: { cols: number; rows: number }) {
  return mask.length === grid.rows && mask.every((r) => r.length === grid.cols && /^[01]+$/.test(r));
}

export function cellsOf(e: { x: number; y: number; w: number; h: number }): [number, number][] {
  const out: [number, number][] = [];
  for (let y = e.y; y < e.y + e.h; y++) for (let x = e.x; x < e.x + e.w; x++) out.push([x, y]);
  return out;
}

const key = (x: number, y: number) => `${x},${y}`;

function onRoadEdge(x: number, y: number, grid: Grid, side: RoadSide) {
  if (side === "top") return y === 0;
  if (side === "bottom") return y === grid.rows - 1;
  if (side === "left") return x === 0;
  return x === grid.cols - 1;
}

/** Is there at least one unprotected cell where an entrance could go? */
export function hasFreeRoadCell(mask: Mask, grid: Grid, side: RoadSide) {
  return cellsOf({ x: 0, y: 0, w: grid.cols, h: grid.rows }).some(([x, y]) => onRoadEdge(x, y, grid, side) && !isProtected(mask, x, y));
}

export function checkFarmReady(mask: Mask, grid: Grid, side: RoadSide): string | null {
  const marked = countProtected(mask);
  if (marked === 0) return "حدّد خلية مزروعة واحدة على الأقل، حتى نعرف ما الذي يجب حمايته.";
  if (grid.cols * grid.rows - marked < LIMITS.minFreeCells) return "المساحة غير المحمية ضيقة جداً على توزيع المرافق. راجع المناطق المحددة.";
  if (!hasFreeRoadCell(mask, grid, side)) return "الجهة المطلة على الطريق محمية بالكامل، فلا مكان للمدخل. اترك فيها خلية واحدة على الأقل.";
  return null;
}

/**
 * Keep only the elements that obey the rules. An element touching even one
 * protected cell is rejected outright, never trimmed.
 */
export function checkLayout(elements: PlanElement[], grid: Grid, mask: Mask, side: RoadSide): CheckedLayout {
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
    if (type !== "path") {
      const other = cells.map(([cx, cy]) => taken.get(key(cx, cy))).find(Boolean);
      if (other) problems.push(`متداخل مع «${other.label}»`);
      const zone = w * h * grid.cellW * grid.cellH;
      if (!(element.builtAreaM2 > 0) || element.builtAreaM2 > zone * 1.01) problems.push("المساحة المبنية لا تتسع لها المنطقة");
    }
    if (type === "entrance" && !cells.some(([cx, cy]) => onRoadEdge(cx, cy, grid, side))) problems.push("المدخل ليس على جهة الطريق");

    if (problems.length) {
      rejected.push({ element, problems });
    } else {
      accepted.push(element);
      if (type !== "path") for (const [cx, cy] of cells) taken.set(key(cx, cy), element);
    }
  }

  return { accepted, rejected, warnings: layoutWarnings(accepted) };
}

function layoutWarnings(accepted: PlanElement[]): string[] {
  const warnings: string[] = [];
  const missing = ELEMENT_TYPES.filter((t) => !accepted.some((e) => e.type === t));
  if (missing.length) warnings.push(`عناصر ناقصة: ${missing.map((t) => TYPE_LABEL[t]).join("، ")}`);

  // Walk from the entrance along paths and parking.
  const walkable = new Set<string>();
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
