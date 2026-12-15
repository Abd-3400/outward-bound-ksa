import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { fetchForecast, type DayWeather } from "./forecast";

const addDays = (d: string, n: number) => { const x = new Date(d + "T00:00:00Z"); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
const todayRiyadh = () => new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);

type C = { id: string; start_date: string; days: number; sites: { latitude: number | null; longitude: number | null } | null };

/**
 * Refreshes the forecast of courses that run within the forecast window (about 9 days) and have a site with
 * coordinates, then applies the weather rules. Uses the service-role client. A course is refetched every 3 hours,
 * or now when `force` (the "update now" button).
 */
export async function refreshWeather(db: SupabaseClient, opts: { courseId?: string; force?: boolean } = {}) {
  const today = todayRiyadh();
  let q = db.from("courses").select("id,start_date,days,sites:location_id(latitude,longitude)")
    .is("deleted_at", null).not("lifecycle_status", "in", "(cancelled,closed,completed,no_go)")
    .lte("start_date", addDays(today, 9)).gte("start_date", addDays(today, -60));
  if (opts.courseId) q = q.eq("id", opts.courseId);
  const { data, error } = await q;
  if (error) throw new Error(error.message);
  const courses = ((data ?? []) as unknown as C[]).filter((c) => c.sites?.latitude != null && c.sites?.longitude != null && addDays(c.start_date, c.days - 1) >= today);
  if (!courses.length) { await db.rpc("apply_weather_risks"); return { courses: 0, fetched: 0, failed: null as string | null }; }

  // skip courses fetched in the last 3 hours
  let due = courses;
  if (!opts.force) {
    const { data: last } = await db.from("course_weather").select("course_id,fetched_at").in("course_id", courses.map((c) => c.id));
    const fresh = new Set((last ?? []).filter((r) => Date.now() - new Date(r.fetched_at as string).getTime() < 3 * 3600_000).map((r) => r.course_id as string));
    due = courses.filter((c) => !fresh.has(c.id));
  }
  // one call per location
  const byLoc = new Map<string, C[]>();
  for (const c of due) { const k = `${Number(c.sites!.latitude).toFixed(3)},${Number(c.sites!.longitude).toFixed(3)}`; (byLoc.get(k) ?? byLoc.set(k, []).get(k)!).push(c); }
  let fetched = 0; let failed: string | null = null;
  for (const [k, cs] of byLoc) {
    const [lat, lon] = k.split(",").map(Number);
    let days: DayWeather[];
    try { days = await fetchForecast(lat, lon); } catch (e) { failed = (e as Error).message; continue; }
    fetched++;
    const now = new Date().toISOString();
    const rows = cs.flatMap((c) => days.filter((d) => d.day >= c.start_date && d.day <= addDays(c.start_date, c.days - 1) && d.day >= addDays(today, -1))
      .map((d) => ({ course_id: c.id, ...d, fetched_at: now })));
    if (rows.length) await db.from("course_weather").upsert(rows, { onConflict: "course_id,day" });
  }
  await db.rpc("apply_weather_risks");
  return { courses: due.length, fetched, failed };
}
