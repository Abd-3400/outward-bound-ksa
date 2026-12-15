/**
 * Daily weather per course site, from the Norwegian Meteorological Institute (api.met.no, free, worldwide,
 * licence CC BY 4.0 — credited on screen). Their terms ask for an identifying User-Agent and at most one call per
 * location every few hours, so forecasts are cached in course_weather and refreshed every 3 hours.
 */
export interface DayWeather {
  day: string; // YYYY-MM-DD, Riyadh
  precip_mm: number; precip_prob: number | null; wind_kmh: number; gust_kmh: number | null;
  temp_max: number; temp_min: number; thunder: boolean; symbol: string | null;
}

interface Step {
  time: string;
  data: {
    instant: { details: { air_temperature?: number; wind_speed?: number; wind_speed_of_gust?: number } };
    next_1_hours?: { summary?: { symbol_code?: string }; details?: { precipitation_amount?: number; probability_of_precipitation?: number } };
    next_6_hours?: { summary?: { symbol_code?: string }; details?: { precipitation_amount?: number; probability_of_precipitation?: number; air_temperature_max?: number; air_temperature_min?: number } };
  };
}

const UA = process.env.WEATHER_USER_AGENT || "obksa-ops/1.0 (+https://outward-bound-ksa.vercel.app)";
const riyadhDate = (iso: string) => new Date(new Date(iso).getTime() + 3 * 3600_000).toISOString().slice(0, 10);
const riyadhHour = (iso: string) => new Date(new Date(iso).getTime() + 3 * 3600_000).getUTCHours();
const r1 = (n: number) => Math.round(n * 10) / 10;

/** Turns met.no time steps into one row per Riyadh day. Exported for the unit test. */
export function toDays(series: Step[]): DayWeather[] {
  const by = new Map<string, Step[]>();
  for (const s of series) { const d = riyadhDate(s.time); (by.get(d) ?? by.set(d, []).get(d)!).push(s); }
  const out: DayWeather[] = [];
  for (const [day, steps] of by) {
    let precip = 0, prob: number | null = null, wind = 0, gust: number | null = null, tmax = -99, tmin = 99, thunder = false;
    let symbol: string | null = null, symbolDist = 99;
    let covered = -1; // hourly steps carry the rain of the next hour; later steps carry 6 hours
    for (const s of steps) {
      const t = new Date(s.time).getTime();
      const i = s.data.instant.details, h1 = s.data.next_1_hours, h6 = s.data.next_6_hours;
      if (i.air_temperature != null) { tmax = Math.max(tmax, i.air_temperature); tmin = Math.min(tmin, i.air_temperature); }
      if (h6?.details?.air_temperature_max != null) tmax = Math.max(tmax, h6.details.air_temperature_max);
      if (h6?.details?.air_temperature_min != null) tmin = Math.min(tmin, h6.details.air_temperature_min);
      if (i.wind_speed != null) wind = Math.max(wind, i.wind_speed * 3.6);
      if (i.wind_speed_of_gust != null) gust = Math.max(gust ?? 0, i.wind_speed_of_gust * 3.6);
      if (h1?.details?.precipitation_amount != null) { precip += h1.details.precipitation_amount; covered = t + 3600_000; }
      else if (h6?.details?.precipitation_amount != null && t >= covered) { precip += h6.details.precipitation_amount; covered = t + 6 * 3600_000; }
      const p = h1?.details?.probability_of_precipitation ?? h6?.details?.probability_of_precipitation;
      if (p != null) prob = Math.max(prob ?? 0, p);
      const code = h1?.summary?.symbol_code ?? h6?.summary?.symbol_code;
      if (code?.includes("thunder")) thunder = true;
      const dist = Math.abs(riyadhHour(s.time) - 12);
      if (code && dist < symbolDist) { symbol = code; symbolDist = dist; }
    }
    if (tmax === -99) continue;
    out.push({ day, precip_mm: r1(precip), precip_prob: prob == null ? null : Math.round(prob), wind_kmh: r1(wind), gust_kmh: gust == null ? null : r1(gust),
      temp_max: r1(tmax), temp_min: r1(tmin), thunder, symbol });
  }
  return out.sort((a, b) => a.day.localeCompare(b.day));
}

export async function fetchForecast(lat: number, lon: number): Promise<DayWeather[]> {
  const u = `https://api.met.no/weatherapi/locationforecast/2.0/complete?lat=${lat.toFixed(4)}&lon=${lon.toFixed(4)}`;
  const r = await fetch(u, { headers: { "User-Agent": UA, Accept: "application/json" }, cache: "no-store", signal: AbortSignal.timeout(15000) });
  if (!r.ok) throw new Error(`weather ${r.status}`);
  const j = (await r.json()) as { properties?: { timeseries?: Step[] } };
  return toDays(j.properties?.timeseries ?? []);
}
