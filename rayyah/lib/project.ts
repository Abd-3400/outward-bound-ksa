"use client";
import { DEFAULT_ASSUMPTIONS, type Assumptions } from "./economics";
import { MAX_CROPS } from "./crops";
import { checkFarmReady, LIMITS, makeGrid, type RawOption, type RoadSide, type Terrain, type Tier } from "./plan";
import type { Content, Farm, Season, SeasonPlan } from "./schema";

export interface Photo {
  dataUrl: string;
  width: number;
  height: number;
  /** Set when the ground width was worked out from the drone's own data. */
  altitudeM: number | null;
  /** The camera was clearly not pointing straight down. */
  oblique: boolean;
}

export interface FarmDraft {
  name: string;
  crops: string[];
  widthM: number | null;
  budget: number | null;
  roadSide: RoadSide;
  notes: string;
}

export interface Project {
  step: number;
  farm: FarmDraft;
  photo: Photo | null;
  terrain: Terrain | null;
  observations: string[];
  plan: RawOption[] | null;
  /** Moves the owner refused, by position in each option's list. */
  declined: Record<Tier, number[]>;
  tier: Tier;
  image: { dataUrl: string; design: string } | null;
  assumptions: Assumptions;
  /** Marketing inputs. They do not affect the design, so they live outside `farm`. */
  season: Season;
  place: string;
  /** Harvest months the owner corrected, by crop. */
  harvest: Record<string, number[]>;
  seasonPlans: { plans: SeasonPlan[]; unsupported: string[]; basis: string } | null;
  content: { data: Content; design: string; unsupported: string[]; season?: Season; place?: string } | null;
}

export const noDeclined = (): Record<Tier, number[]> => ({ economy: [], balanced: [], full: [] });

export const newProject = (): Project => ({
  step: 0,
  farm: { name: "", crops: [], widthM: null, budget: null, roadSide: "bottom", notes: "" },
  photo: null,
  terrain: null,
  observations: [],
  plan: null,
  declined: noDeclined(),
  tier: "balanced",
  image: null,
  assumptions: DEFAULT_ASSUMPTIONS,
  season: "any",
  place: "",
  harvest: {},
  seasonPlans: null,
  content: null,
});

/** Identifies the exact design a picture or text was made for. */
export const designKey = (p: Project) => `joined:${p.tier}:${[...p.declined[p.tier]].sort((a, b) => a - b).join(",")}`;

/** What the season plans were based on, to flag them when it changes. */
export const seasonBasis = (p: Project) => JSON.stringify([p.farm.crops, p.farm.crops.map((c) => p.harvest[c] ?? null), p.place]);

export const photoLength = (widthM: number, photo: Photo) => (widthM * photo.height) / photo.width;

export function farmErrors(f: FarmDraft, photo: Photo | null) {
  const e: Partial<Record<"crops" | "widthM" | "budget" | "photo", string>> = {};
  if (!f.crops.length) e.crops = "اختر محصولاً واحداً على الأقل";
  else if (f.crops.length > MAX_CROPS) e.crops = `اختر ${MAX_CROPS} محصولاً بحد أقصى`;
  if (!photo) e.photo = "ارفع صورة الدرون";
  const bad = (n: number) => n < LIMITS.minSide || n > LIMITS.maxSide;
  if (f.widthM === null || bad(f.widthM) || (photo && bad(photoLength(f.widthM, photo)))) e.widthM = `أدخل رقماً بين ${LIMITS.minSide} و${LIMITS.maxSide} متر`;
  if (f.budget === null || f.budget < LIMITS.minBudget || f.budget > LIMITS.maxBudget) e.budget = "أدخل ميزانية من 1,000 ر.س فأكثر";
  return e;
}

export function asFarm(f: FarmDraft, photo: Photo | null): Farm | null {
  if (Object.keys(farmErrors(f, photo)).length) return null;
  return { ...f, widthM: f.widthM!, budget: f.budget!, lengthM: photoLength(f.widthM!, photo!) };
}

/** Changing the farm outdates the design, but not the reading of the photo. */
export const editFarm = (p: Project, patch: Partial<FarmDraft>): Project => ({ ...p, farm: { ...p.farm, ...patch }, ...noDesign() });
export const noDesign = () => ({ plan: null, declined: noDeclined(), image: null, content: null });
export const photoGrid = (photo: Photo) => makeGrid(photo.width, photo.height);

export const terrainProblem = (p: Project) => (p.photo && p.terrain ? checkFarmReady(p.terrain, photoGrid(p.photo), p.farm.roadSide) : "حلّل الصورة أولاً.");

// ---- Saved on this device only (IndexedDB, because photos outgrow localStorage) ----

function db(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("rayyah", 2);
    req.onupgradeneeded = () => {
      // Version 1 stored hand-drawn grids, which no longer mean anything.
      if (req.result.objectStoreNames.contains("kv")) req.result.deleteObjectStore("kv");
      req.result.createObjectStore("kv");
    };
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
