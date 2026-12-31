import placesJson from "@/data/places.json";
import transportJson from "@/data/transport.json";
import type { Companion, Interest, Place, Prefs, Transport } from "./types";

export const PLACES = placesJson as Place[];
export const TRANSPORT = transportJson as {
  verified: boolean; note: string; roadFactor: number;
  origin: { name: string; lat: number; lng: number };
  modes: Record<Transport, { label: string; kmh: number; overheadMinutes: number; baseCost: number; costPerKm: number; maxLegKm: number | null }>;
};
const byId = new Map(PLACES.map((p) => [p.id, p]));
export const getPlace = (id: string) => byId.get(id);
export const LANDMARKS = PLACES.filter((p) => p.cameraLandmark);

export const INTERESTS: Record<Interest, string> = {
  roses: "الورد", nature: "الطبيعة", heritage: "التراث", museum: "المتاحف",
  family: "ترفيه عائلي", adventure: "مغامرة", shopping: "تسوق", photo: "تصوير",
};
export const COMPANIONS: Record<Companion, { label: string; people: number }> = {
  solo: { label: "وحدي", people: 1 }, couple: { label: "زوجان", people: 2 },
  family: { label: "العائلة", people: 4 }, friends: { label: "أصدقاء", people: 3 },
};
export const DURATIONS = [
  { min: 120, label: "ساعتين" }, { min: 300, label: "نصف يوم" }, { min: 600, label: "يوم كامل" },
];
export const LIMITS = { budgetMax: 5000, peopleMax: 12, stopsMin: 2, stopsMax: 5, noteMax: 300 };

export const DEFAULT_PREFS: Prefs = {
  budget: 300, durationMin: 300, stops: 3, start: "16:00",
  companion: "family", people: 4, transport: "car", interests: ["roses", "nature"], note: "",
};
export const SAMPLE_PREFS: Prefs = {
  budget: 250, durationMin: 300, stops: 3, start: "15:30",
  companion: "couple", people: 2, transport: "car", interests: ["roses", "heritage", "photo"],
  note: "نحب الغروب والأماكن الهادئة",
};

/** يحوّل أي مدخل (من العميل أو التخزين المحلي) إلى تفضيلات صالحة. */
export function sanitizePrefs(raw: unknown): Prefs {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const num = (v: unknown, d: number, lo: number, hi: number) => {
    const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
    return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : d;
  };
  const companion = (typeof r.companion === "string" && Object.hasOwn(COMPANIONS, r.companion) ? r.companion : DEFAULT_PREFS.companion) as Companion;
  return {
    budget: num(r.budget, DEFAULT_PREFS.budget, 0, LIMITS.budgetMax),
    durationMin: num(r.durationMin, DEFAULT_PREFS.durationMin, 60, 720),
    stops: num(r.stops, DEFAULT_PREFS.stops, LIMITS.stopsMin, LIMITS.stopsMax),
    start: typeof r.start === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(r.start) ? r.start : DEFAULT_PREFS.start,
    companion,
    people: num(r.people, COMPANIONS[companion].people, 1, LIMITS.peopleMax),
    transport: (typeof r.transport === "string" && Object.hasOwn(TRANSPORT.modes, r.transport) ? r.transport : "car") as Transport,
    interests: Array.isArray(r.interests) ? [...new Set(r.interests)].filter((i): i is Interest => typeof i === "string" && Object.hasOwn(INTERESTS, i)) : [],
    note: typeof r.note === "string" ? r.note.slice(0, LIMITS.noteMax) : "",
  };
}
export const sanitizeIds = (raw: unknown): string[] =>
  Array.isArray(raw) ? [...new Set(raw)].filter((x): x is string => typeof x === "string" && byId.has(x)) : [];
