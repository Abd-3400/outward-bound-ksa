import "server-only";
import { NextResponse } from "next/server";
import { adminClient } from "./server";

/** Client IP as seen by Vercel's edge (first X-Forwarded-For hop). */
export const clientIp = (req: Request) => (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim() || req.headers.get("x-real-ip") || "unknown";

/**
 * Fixed-window rate limit backed by Postgres (`rate_limit_hit`). Returns a 429 response when the limit is exceeded,
 * or null to continue. Fails open if the limiter itself is unavailable so a DB hiccup never locks users out.
 */
export async function limit(req: Request, bucket: string, max: number, windowSeconds: number, who?: string): Promise<NextResponse | null> {
  try {
    const key = `${bucket}:${who ?? clientIp(req)}`;
    const { data, error } = await adminClient().rpc("rate_limit_hit", { p_key: key, p_max: max, p_window_seconds: windowSeconds });
    if (error || data !== false) return null;
    return NextResponse.json({ error: "طلبات كثيرة جدًا، حاول بعد قليل" }, { status: 429, headers: { "Retry-After": String(windowSeconds) } });
  } catch {
    return null;
  }
}
