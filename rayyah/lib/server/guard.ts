import "server-only";
import { fail } from "./ai";

const hits = new Map<string, number[]>();
const HOUR = 3_600_000;

/**
 * Cheap protection for a metered key behind a public page. The counter lives in
 * one server instance, so it slows abuse rather than stopping it; the README
 * explains the real limits to set at the AI provider and Vercel.
 */
export function guard(req: Request, bucket: string, perHour: number): Response | null {
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return fail("forbidden");

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  const id = `${bucket}:${ip}`;
  const now = Date.now();
  const recent = (hits.get(id) ?? []).filter((t) => now - t < HOUR);
  if (recent.length >= perHour) return fail("app_limit");
  recent.push(now);
  hits.set(id, recent);
  if (hits.size > 5000) for (const [k, v] of hits) if (now - v[v.length - 1] > HOUR) hits.delete(k);
  return null;
}
