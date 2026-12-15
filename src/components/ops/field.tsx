"use client";
import Link from "next/link";
import { useState } from "react";
import { Bus, FileText, Siren } from "lucide-react";
import { sb } from "@/lib/supabase";
import { useLoad } from "@/lib/ops/data";
import { useToast } from "@/components/ui";
import { ReportIncident } from "@/components/ops/safety";

type Trip = { direction: "outbound" | "return"; planned_at: string | null; departed_at: string | null; arrived_at: string | null };
const DIR = { outbound: "الذهاب", return: "العودة" } as const;
const t = (s: string) => new Date(s).toLocaleTimeString("ar-SA-u-ca-gregory", { hour: "2-digit", minute: "2-digit" });

/** Quick field actions on the field course page: bus stamps, incident, post-course report. */
export function FieldActions({ courseId, lead }: { courseId: string; lead: boolean }) {
  const toast = useToast();
  const trips = useLoad<Trip[]>(() => sb().from("bus_trips").select("direction,planned_at,departed_at,arrived_at").eq("course_id", courseId) as never, [courseId]);
  const [busy, setBusy] = useState(false);
  const stamp = async (direction: Trip["direction"], k: "departed_at" | "arrived_at") => {
    setBusy(true);
    const cur = trips.data?.find((x) => x.direction === direction);
    const { error } = await sb().from("bus_trips").upsert(
      { course_id: courseId, direction, planned_at: cur?.planned_at ?? new Date().toISOString(), [k]: new Date().toISOString(), updated_at: new Date().toISOString() },
      { onConflict: "course_id,direction" },
    );
    setBusy(false);
    if (error) return toast(error.message, "err");
    toast(k === "departed_at" ? "سُجّل انطلاق الحافلة" : "سُجّل وصول الحافلة", "ok");
    trips.reload();
  };
  return (
    <section className="card space-y-3 p-4" data-tour="field-actions">
      <h2 className="text-sm font-bold text-navy">أزرار الميدان</h2>
      <div className="grid gap-2 sm:grid-cols-2">
        {(["outbound", "return"] as const).map((d) => {
          const b = trips.data?.find((x) => x.direction === d);
          return (
            <div key={d} className="flex items-center justify-between gap-2 rounded-2xl bg-sand-light/60 p-3 text-sm">
              <span className="flex items-center gap-2 font-semibold"><Bus className="h-4 w-4 text-desert" /> حافلة {DIR[d]}</span>
              {!b?.departed_at ? (
                <button className="btn-primary btn-sm" disabled={busy} onClick={() => stamp(d, "departed_at")}>انطلقت الآن</button>
              ) : !b.arrived_at ? (
                <span className="flex items-center gap-2"><span className="text-xs text-muted">انطلقت {t(b.departed_at)}</span><button className="btn-ghost btn-sm" disabled={busy} onClick={() => stamp(d, "arrived_at")}>وصلت الآن</button></span>
              ) : (
                <span className="text-xs text-forest">وصلت {t(b.arrived_at)}</span>
              )}
            </div>
          );
        })}
      </div>
      <div className="flex flex-wrap gap-2">
        <span className="inline-flex items-center gap-1"><Siren className="h-4 w-4 text-red-600" /><ReportIncident courseId={courseId} label="بلاغ حادث" onDone={() => toast("وصل البلاغ لإدارة السلامة", "ok")} /></span>
        {lead && <Link href={`/ops/course?id=${courseId}&tab=report`} className="btn-ghost btn-sm"><FileText className="h-4 w-4" /> تقرير ما بعد الكورس</Link>}
      </div>
    </section>
  );
}
