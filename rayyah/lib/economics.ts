import { cellsOf, gardenM2, type Grid, type PlanElement } from "./plan";

// Every number here is a placeholder the owner is asked to replace. None of
// them comes from a market survey, and the UI says so.
export const ASSUMPTIONS = [
  { key: "entranceUnit", group: "cost", label: "تجهيز المدخل", unit: "ر.س", value: 15000, max: 1e7 },
  { key: "parkingM2", group: "cost", label: "المواقف", unit: "ر.س/م²", value: 60, max: 1e5 },
  { key: "pathM2", group: "cost", label: "الممرات", unit: "ر.س/م²", value: 120, max: 1e5 },
  { key: "pathWidth", group: "cost", label: "عرض الممر", unit: "م", value: 2, max: 20 },
  { key: "seatingM2", group: "cost", label: "الجلسات", unit: "ر.س/م²", value: 350, max: 1e5 },
  { key: "cafeM2", group: "cost", label: "المقهى", unit: "ر.س/م²", value: 2500, max: 1e5 },
  { key: "restroomM2", group: "cost", label: "دورات المياه", unit: "ر.س/م²", value: 3500, max: 1e5 },
  { key: "gardenM2", group: "cost", label: "أحواض الورد", unit: "ر.س/م²", value: 80, max: 1e5 },
  { key: "moveM2", group: "cost", label: "نقل المزروعات", unit: "ر.س/م²", value: 40, max: 1e5 },
  { key: "fixedCost", group: "cost", label: "تصميم وتراخيص", unit: "ر.س", value: 20000, max: 1e8 },
  { key: "contingency", group: "cost", label: "احتياطي", unit: "%", value: 15, max: 100 },
  { key: "ticket", group: "revenue", label: "رسم الدخول للزائر", unit: "ر.س", value: 35, max: 1e5 },
  { key: "cafeSpend", group: "revenue", label: "متوسط فاتورة المقهى", unit: "ر.س", value: 25, max: 1e5 },
  { key: "cafeShare", group: "revenue", label: "زوار يشترون من المقهى", unit: "%", value: 50, max: 100 },
  { key: "openDays", group: "revenue", label: "أيام التشغيل في السنة", unit: "يوم", value: 150, max: 366 },
  { key: "seatM2", group: "revenue", label: "مساحة الجلوس للزائر", unit: "م²", value: 3, max: 1000 },
  { key: "carM2", group: "revenue", label: "مساحة الموقف للسيارة", unit: "م²", value: 25, max: 1000 },
  { key: "perCar", group: "revenue", label: "زوار في السيارة", unit: "زائر", value: 3, max: 60 },
  { key: "turns", group: "revenue", label: "دفعات الزوار في اليوم", unit: "دفعة", value: 2, max: 24 },
  { key: "occupancy", group: "revenue", label: "نسبة الإشغال", unit: "%", value: 50, max: 100 },
  { key: "opexDay", group: "running", label: "تشغيل ثابت لليوم", unit: "ر.س", value: 600, max: 1e7 },
  { key: "opexShare", group: "running", label: "تكاليف متغيرة من الدخل", unit: "%", value: 30, max: 100 },
] as const;

export type AssumptionKey = (typeof ASSUMPTIONS)[number]["key"];
export type Assumptions = Record<AssumptionKey, number>;

export const GROUP_LABEL = { cost: "تكاليف الإنشاء", revenue: "الزوار والدخل", running: "التشغيل" } as const;

export const DEFAULT_ASSUMPTIONS = Object.fromEntries(ASSUMPTIONS.map((a) => [a.key, a.value])) as Assumptions;

export interface Estimate {
  capex: number;
  visitorsPerDay: number;
  revenue: number;
  opex: number;
  net: number;
  /** null when the option never pays for itself under these assumptions. */
  paybackYears: number | null;
  /** What caps the number of visitors. */
  limitedBy: "seating" | "parking";
}

export function estimate(elements: PlanElement[], grid: Grid, a: Assumptions, movedCells = 0): Estimate {
  const built = (type: PlanElement["type"]) => elements.filter((e) => e.type === type).reduce((s, e) => s + e.builtAreaM2, 0);

  // Count each path cell once, and not where a facility sits on top of it.
  const covered = new Set(elements.filter((e) => e.type !== "path").flatMap(cellsOf).map(String));
  const pathCells = new Set(elements.filter((e) => e.type === "path").flatMap(cellsOf).map(String).filter((c) => !covered.has(c)));
  const pathLength = pathCells.size * ((grid.cellW + grid.cellH) / 2);

  const base =
    elements.filter((e) => e.type === "entrance").length * a.entranceUnit +
    built("parking") * a.parkingM2 +
    pathLength * a.pathWidth * a.pathM2 +
    built("seating") * a.seatingM2 +
    built("cafe") * a.cafeM2 +
    built("restroom") * a.restroomM2 +
    gardenM2(elements, grid) * a.gardenM2 +
    movedCells * grid.cellW * grid.cellH * a.moveM2 +
    a.fixedCost;
  const capex = base * (1 + a.contingency / 100);

  const seats = a.seatM2 > 0 ? Math.floor(built("seating") / a.seatM2) : 0;
  const byCar = a.carM2 > 0 ? Math.floor(built("parking") / a.carM2) * a.perCar : 0;
  const visitorsPerDay = Math.min(seats, byCar) * a.turns * (a.occupancy / 100);
  const hasCafe = elements.some((e) => e.type === "cafe");
  const perVisitor = a.ticket + (hasCafe ? a.cafeSpend * (a.cafeShare / 100) : 0);
  const revenue = visitorsPerDay * a.openDays * perVisitor;
  const opex = a.opexDay * a.openDays + revenue * (a.opexShare / 100);
  const net = revenue - opex;

  return { capex, visitorsPerDay, revenue, opex, net, paybackYears: net > 0 ? capex / net : null, limitedBy: seats <= byCar ? "seating" : "parking" };
}
