"use client";
import { api } from "../api";
import { sb } from "../supabase";

export type ActionResult = { ok: boolean; message?: string; status?: string; stats?: Record<string, number>; now?: string; action?: string };
export const journeyAction = (body: Record<string, unknown>) => api<ActionResult>("/api/journey/action", "POST", body);

/** Download a PDF / Excel report through the export API (keeps the auth token out of the URL). */
export async function downloadReport(params: Record<string, string | number | undefined | null>) {
  const { data } = await sb().auth.getSession();
  const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== "").map(([k, v]) => [k, String(v)]));
  const res = await fetch(`/api/reports/export?${q}`, { headers: { Authorization: `Bearer ${data.session?.access_token ?? ""}` } });
  if (!res.ok) {
    const j = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(j.error || `HTTP ${res.status}`);
  }
  const blob = await res.blob();
  const cd = res.headers.get("content-disposition") ?? "";
  const m = /filename\*=UTF-8''([^;]+)/.exec(cd);
  const name = m ? decodeURIComponent(m[1]) : `report.${params.format}`;
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
