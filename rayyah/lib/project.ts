"use client";
import { DEFAULT_ASSUMPTIONS, type Assumptions } from "./economics";
import { emptyMask, LIMITS, makeGrid, type Mask, type PlanOption, type RoadSide, type Tier } from "./plan";
import type { Content, Farm } from "./schema";

export interface Photo {
  dataUrl: string;
  width: number;
  height: number;
}

export interface FarmDraft {
  name: string;
  widthM: number | null;
  lengthM: number | null;
  crop: string;
  budget: number | null;
  roadSide: RoadSide;
  notes: string;
}

export interface Project {
  step: number;
  farm: FarmDraft;
  mask: Mask;
  photo: Photo | null;
  /** Cells of the photo whose original pixels must survive the edit. */
  photoMask: Mask;
  plan: PlanOption[] | null;
  tier: Tier;
  image: { dataUrl: string; tier: Tier; restored: boolean } | null;
  assumptions: Assumptions;
  content: { data: Content; tier: Tier; unsupported: string[] } | null;
}

export const newProject = (): Project => ({
  step: 0,
  farm: { name: "", widthM: null, lengthM: null, crop: "", budget: null, roadSide: "bottom", notes: "" },
  mask: [],
  photo: null,
  photoMask: [],
  plan: null,
  tier: "balanced",
  image: null,
  assumptions: DEFAULT_ASSUMPTIONS,
  content: null,
});

export function farmErrors(f: FarmDraft): Partial<Record<keyof FarmDraft, string>> {
  const e: Partial<Record<keyof FarmDraft, string>> = {};
  const side = (v: number | null) => (v === null || v < LIMITS.minSide || v > LIMITS.maxSide ? `أدخل رقماً بين ${LIMITS.minSide} و${LIMITS.maxSide} متر` : undefined);
  if (side(f.widthM)) e.widthM = side(f.widthM);
  if (side(f.lengthM)) e.lengthM = side(f.lengthM);
  if (!e.widthM && !e.lengthM && Math.max(f.widthM! / f.lengthM!, f.lengthM! / f.widthM!) > LIMITS.maxAspect)
    e.lengthM = `أحد البعدين أكبر من الآخر بأكثر من ${LIMITS.maxAspect} أضعاف. أدخل الجزء الذي تريد تطويره فقط`;
  if (f.crop.trim().length < 2) e.crop = "اكتب المحصول الرئيسي";
  if (f.budget === null || f.budget < LIMITS.minBudget || f.budget > LIMITS.maxBudget) e.budget = "أدخل ميزانية من 1,000 ر.س فأكثر";
  return e;
}

export const asFarm = (f: FarmDraft): Farm | null => (Object.keys(farmErrors(f)).length ? null : (f as Farm));

/** Apply an edit to the farm form and drop whatever it makes out of date. */
export function editFarm(p: Project, patch: Partial<FarmDraft>): Project {
  const farm = { ...p.farm, ...patch };
  let mask = p.mask;
  const valid = asFarm(farm);
  if (valid) {
    const g = makeGrid(valid.widthM, valid.lengthM);
    if (mask.length !== g.rows || mask[0]?.length !== g.cols) mask = emptyMask(g.cols, g.rows);
  }
  return { ...p, farm, mask, plan: null, image: null, content: null };
}

// ---- Saved on this device only (IndexedDB, because photos outgrow localStorage) ----

function db(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("rayyah", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("kv");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function loadProject(): Promise<Project | null> {
  await queue;
  try {
    const d = await db();
    const saved = await new Promise<Project | undefined>((resolve, reject) => {
      const r = d.transaction("kv").objectStore("kv").get("project");
      r.onsuccess = () => resolve(r.result);
      r.onerror = () => reject(r.error);
    });
    d.close();
    return saved ? { ...newProject(), ...saved, assumptions: { ...DEFAULT_ASSUMPTIONS, ...saved.assumptions } } : null;
  } catch {
    return null;
  }
}

/** Resolves to false when the browser refuses to store (private mode, full disk). */
export function saveProject(p: Project): Promise<boolean> {
  // One write at a time, so an older state never lands after a newer one.
  queue = queue.then(() => write(p));
  return queue;
}
let queue: Promise<boolean> = Promise.resolve(true);

async function write(p: Project): Promise<boolean> {
  try {
    const d = await db();
    await new Promise<void>((resolve, reject) => {
      const t = d.transaction("kv", "readwrite");
      t.objectStore("kv").put(p, "project");
      t.oncomplete = () => resolve();
      t.onerror = t.onabort = () => reject(t.error);
    });
    d.close();
    return true;
  } catch {
    return false;
  }
}
