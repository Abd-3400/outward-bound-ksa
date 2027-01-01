// Farm geometry and layout rules. Shared by the server (which filters what the
// model returns) and the browser (which filters again before drawing).

export const ELEMENT_TYPES = ["entrance", "parking", "path", "seating", "cafe", "restroom", "garden"] as const;
export type ElementType = (typeof ELEMENT_TYPES)[number];

export const TYPE_LABEL: Record<ElementType, string> = {
  entrance: "مدخل",
  parking: "مواقف",
  path: "ممر",
  seating: "جلسات",
  cafe: "مقهى",
  restroom: "دورات مياه",
  garden: "أحواض ورد",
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

  const layout = checkLayout(raw.elements, grid, mask, side, t);
  const moved = relocations.filter((r) => r.status === "moved");
  const crops = new Set([...plantedCells(t, mask), ...moved.flatMap((r) => cellsOf({ x: r.toX, y: r.toY, w: r.w, h: r.h }))].map(([x, y]) => key(x, y)));
  const beside = layout.accepted.filter((e) => e.type === "garden" && cellsOf(e).some(([x, y]) => nearCrop(crops, x, y)));
  const rejected = [...layout.rejected, ...beside.map((element) => ({ element, problems: ["ملاصق للمزروع"] }))];
  const accepted = joinLayout(layout.accepted.filter((e) => !beside.includes(e)), grid, mask, t, crops);
  return { tier: raw.tier, summary: raw.summary, relocations, movedCells, mask, accepted, rejected, warnings: layoutWarnings(accepted, t) };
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
    if (["seating", "cafe", "restroom", "garden"].includes(type) && cells.some(([cx, cy]) => terrain?.[cy][cx] === "R")) problems.push("يسد طريقاً قائماً");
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
  const missing = ELEMENT_TYPES.filter((t) => t !== "garden" && !accepted.some((e) => e.type === t));
  if (missing.length) warnings.push(`عناصر ناقصة: ${missing.map((t) => TYPE_LABEL[t]).join("، ")}`);

  const reached = walk(accepted, terrain);
  if (reached.size) for (const e of accepted) if (e.type !== "garden" && !isLinked(e, reached)) warnings.push(`«${e.label}» غير متصل بالمدخل عبر ممر`);
  return warnings;
}

const near4 = (x: number, y: number) => [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]] as [number, number][];

/** Every cell reachable from the entrance along new paths, parking and existing roads. */
function walk(accepted: PlanElement[], terrain?: Terrain): Set<string> {
  const walkable = new Set<string>();
  terrain?.forEach((row, y) => [...row].forEach((k, x) => k === "R" && walkable.add(key(x, y))));
  for (const e of accepted) if (e.type === "path" || e.type === "entrance" || e.type === "parking") cellsOf(e).forEach(([x, y]) => walkable.add(key(x, y)));
  const queue = accepted.filter((e) => e.type === "entrance").flatMap(cellsOf);
  const reached = new Set(queue.map(([x, y]) => key(x, y)));
  for (let i = 0; i < queue.length; i++) {
    for (const [nx, ny] of near4(...queue[i])) {
      const k = key(nx, ny);
      if (walkable.has(k) && !reached.has(k)) {
        reached.add(k);
        queue.push([nx, ny]);
      }
    }
  }
  return reached;
}

const isLinked = (e: PlanElement, reached: Set<string>) => cellsOf(e).some(([x, y]) => reached.has(key(x, y)) || near4(x, y).some(([nx, ny]) => reached.has(key(nx, ny))));

export const plantedCells = (t: Terrain, mask: Mask) => cellsOf({ x: 0, y: 0, w: t[0].length, h: t.length }).filter(([x, y]) => t[y][x] === "P" && isProtected(mask, x, y));

/** The cell or one of its eight neighbours is planted. */
export const nearCrop = (crops: Set<string>, x: number, y: number) => cellsOf({ x: x - 1, y: y - 1, w: 3, h: 3 }).some(([cx, cy]) => crops.has(key(cx, cy)));

/** Gaps wider than this are open land, not leftovers between facilities. */
const MAX_GAP_M = 16;
export const gapCells = (grid: Grid) => Math.min(5, Math.floor(MAX_GAP_M / Math.max(grid.cellW, grid.cellH)));

/** Cover a set of cells with as few rectangles as a simple sweep finds. */
function toRects(cells: Set<string>): { x: number; y: number; w: number; h: number }[] {
  const left = new Set(cells);
  const out: { x: number; y: number; w: number; h: number }[] = [];
  const sorted = [...cells].map((c) => c.split(",").map(Number)).sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  for (const [x, y] of sorted) {
    if (!left.has(key(x, y))) continue;
    let w = 1;
    while (left.has(key(x + w, y))) w++;
    let h = 1;
    while (Array.from({ length: w }, (_, i) => left.has(key(x + i, y + h))).every(Boolean)) h++;
    const r = { x, y, w, h };
    cellsOf(r).forEach(([cx, cy]) => left.delete(key(cx, cy)));
    out.push(r);
  }
  return out;
}

/**
 * Turn separate facilities into one connected place: paths to anything cut off,
 * then rose beds on the bare ground left between facilities. Nothing is added
 * on or right beside the crops.
 */
function joinLayout(accepted: PlanElement[], grid: Grid, mask: Mask, terrain: Terrain, crops: Set<string>): PlanElement[] {
  const all = [...accepted];
  const busy = new Set(all.flatMap(cellsOf).map(([x, y]) => key(x, y)));
  const open = (x: number, y: number) => x >= 0 && y >= 0 && x < grid.cols && y < grid.rows && !busy.has(key(x, y)) && !isProtected(mask, x, y) && !nearCrop(crops, x, y);
  const add = (type: "path" | "garden", label: string, reason: string, cells: Set<string>) => {
    for (const r of toRects(cells)) all.push({ type, label, reason, ...r, builtAreaM2: r.w * r.h * grid.cellW * grid.cellH });
    cells.forEach((c) => busy.add(c));
  };

  for (const e of accepted) {
    const reached = walk(all, terrain);
    if (!reached.size || e.type === "garden" || isLinked(e, reached)) continue;
    const goal = new Set(cellsOf(e).flatMap(([x, y]) => near4(x, y)).map(([x, y]) => key(x, y)));
    const from = new Map<string, string | null>([...reached].map((c) => [c, null]));
    const queue = [...reached];
    for (let i = 0; i < queue.length; i++) {
      const at = queue[i];
      if (goal.has(at)) {
        const cells = new Set<string>();
        for (let c: string | null = at; c && !reached.has(c); c = from.get(c) ?? null) cells.add(c);
        add("path", "ممر وصل", `يصل «${e.label}» ببقية الممرات.`, cells);
        break;
      }
      const [x, y] = at.split(",").map(Number);
      for (const [nx, ny] of near4(x, y)) {
        const k = key(nx, ny);
        if (!from.has(k) && open(nx, ny)) {
          from.set(k, at);
          queue.push(k);
        }
      }
    }
  }

  // A cell is a gap when something stands close to it on two opposite sides.
  const reach = gapCells(grid);
  const filled = new Set<string>();
  const taken = (x: number, y: number) => busy.has(key(x, y)) || filled.has(key(x, y));
  const faces = (x: number, y: number, dx: number, dy: number) => {
    for (let i = 1; i <= reach; i++) if (taken(x + dx * i, y + dy * i)) return i;
    return Infinity;
  };
  for (let grew = reach > 0; grew; ) {
    const found = cellsOf({ x: 0, y: 0, w: grid.cols, h: grid.rows }).filter(
      ([x, y]) => !filled.has(key(x, y)) && open(x, y) && Math.min(faces(x, y, -1, 0) + faces(x, y, 1, 0), faces(x, y, 0, -1) + faces(x, y, 0, 1)) <= reach + 1,
    );
    found.forEach(([x, y]) => filled.add(key(x, y)));
    grew = found.length > 0;
  }
  const onRoad = (c: string) => {
    const [x, y] = c.split(",").map(Number);
    return terrain[y][x] === "R";
  };
  add("path", "ممر بين المرافق", "يكمل الطريق القائم بين المرافق.", new Set([...filled].filter(onRoad)));
  add("garden", "حوض ورد", "يملأ الفراغ بين المرافق ويفصلها عن التراب.", new Set([...filled].filter((c) => !onRoad(c))));
  return all;
}

/** Rose beds: the gaps filled, plus the edges of zones larger than their building. */
export function gardenM2(elements: PlanElement[], grid: Grid): number {
  const cell = grid.cellW * grid.cellH;
  return elements.reduce((sum, e) => {
    if (e.type === "garden") return sum + e.w * e.h * cell;
    return e.type === "path" || e.type === "entrance" || gapCells(grid) < 1 ? sum : sum + Math.max(0, e.w * e.h * cell - e.builtAreaM2);
  }, 0);
}
