import type { Place, Prefs } from "./types";

export async function postJson<T>(url: string, body: unknown, timeoutMs = 28000): Promise<T> {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(timeoutMs) });
  if (!res.ok) throw new Error(String(res.status));
  return res.json() as Promise<T>;
}
const target = (p: Place) => (p.verified.coords ? `${p.coords.lat},${p.coords.lng}` : `${p.name}، الطائف`);
/** نرسل اسم المكان ما دامت إحداثياته غير مؤكدة، كي يعتمد التوجيه على بيانات Google لا على نقطتنا التقريبية. */
export function directionsUrl(stops: Place[], mode: Prefs["transport"] = "car") {
  const u = new URL("https://www.google.com/maps/dir/?api=1"), last = stops[stops.length - 1];
  u.searchParams.set("destination", target(last));
  if (stops.length > 1) u.searchParams.set("waypoints", stops.slice(0, -1).map(target).join("|"));
  u.searchParams.set("travelmode", mode === "walk" ? "walking" : "driving");
  return u.toString();
}
