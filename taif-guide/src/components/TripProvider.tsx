"use client";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { sanitizeIds, sanitizePrefs } from "@/lib/data";
import { sanitizeUnmet } from "@/lib/unmet";
import type { Trip } from "@/lib/types";

const KEY = "taif-guide-trip-v1";
interface Ctx { trip: Trip | null; ready: boolean; setTrip: (t: Trip) => void }
const TripCtx = createContext<Ctx>({ trip: null, ready: false, setTrip: () => {} });
export const useTrip = () => useContext(TripCtx);

function load(): Trip | null {
  try {
    const r = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (!r || typeof r !== "object") return null;
    return {
      prefs: sanitizePrefs(r.prefs), stopIds: sanitizeIds(r.stopIds), closedIds: sanitizeIds(r.closedIds),
      reasons: r.reasons && typeof r.reasons === "object" ? r.reasons : {}, source: ["ai", "rules", "manual"].includes(r.source) ? r.source : "manual",
      shortfall: r.shortfall && typeof r.shortfall.message === "string" && Array.isArray(r.shortfall.suggestions) ? r.shortfall : null,
      unmet: sanitizeUnmet(r.unmet),
      aiNote: typeof r.aiNote === "string" ? r.aiNote : undefined,
    };
  } catch { return null; }
}
export function TripProvider({ children }: { children: ReactNode }) {
  const [trip, set] = useState<Trip | null>(null), [ready, setReady] = useState(false);
  useEffect(() => { set(load()); setReady(true); }, []);
  const setTrip = useCallback((t: Trip) => {
    set(t);
    try { localStorage.setItem(KEY, JSON.stringify(t)); } catch { /* التصفح الخاص: تبقى الخطة في الذاكرة */ }
  }, []);
  return <TripCtx value={{ trip, ready, setTrip }}>{children}</TripCtx>;
}
