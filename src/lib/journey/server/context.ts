import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { adminClient } from "@/lib/server";
import type { Course, JourneySettings, Participant } from "@/lib/types";
import { DEFAULT_TEMPLATES, renderTemplate, templateValues } from "../shared";

export interface Ctx {
  db: SupabaseClient;
  settings: JourneySettings;
  templates: Record<string, string>;
  /** "Now" for the journey. In simulation mode an admin can move this clock to test future stages. */
  now: Date;
  site: string;
}

export async function loadCtx(db: SupabaseClient = adminClient()): Promise<Ctx> {
  const { data, error } = await db.from("journey_settings").select("*").eq("id", 1).maybeSingle<JourneySettings>();
  if (error) throw new Error(error.message);
  const settings = data ?? ({ id: 1, simulation_mode: true, voice_calls_enabled: false, email_enabled: false, whatsapp_number: null, reminder1_days: 3, reminder2_days: 1, send_hour: 10, fallback_hours: 48, max_call_attempts: 2, call_retry_hours: 3, quiet_start: 22, quiet_end: 8, family_update_hour: 18, feedback_days_after: 2, daily_summary_hour: 8, templates: {}, wa_templates: {}, sim_clock_offset_minutes: 0, last_daily_summary: null } as JourneySettings);
  const custom = Object.fromEntries(Object.entries(settings.templates ?? {}).filter(([, v]) => typeof v === "string" && v.trim()));
  return {
    db,
    settings,
    templates: { ...DEFAULT_TEMPLATES, ...custom },
    now: clockNow(settings),
    site: (process.env.NEXT_PUBLIC_SITE_URL || "https://outward-bound-ksa.vercel.app").replace(/\/$/, ""),
  };
}

export function clockNow(s: Pick<JourneySettings, "simulation_mode" | "sim_clock_offset_minutes">) {
  const offset = s.simulation_mode ? s.sim_clock_offset_minutes || 0 : 0;
  return new Date(Date.now() + offset * 60_000);
}

export function render(ctx: Ctx, key: string, p: Participant, c: Course) {
  const tpl = ctx.templates[key] ?? "";
  return renderTemplate(tpl, templateValues({ participant: p, course: c, whatsappNumber: ctx.settings.whatsapp_number, siteUrl: ctx.site, now: ctx.now }));
}

export function values(ctx: Ctx, p: Participant, c: Course) {
  return templateValues({ participant: p, course: c, whatsappNumber: ctx.settings.whatsapp_number, siteUrl: ctx.site, now: ctx.now });
}

/** Write a line to the audit log (exports, settings changes, simulator actions). */
export async function audit(db: SupabaseClient, entity: string, entityId: string | null, action: string, userId: string | null, details?: unknown) {
  await db.from("audit_log").insert({ entity, entity_id: entityId, action, user_id: userId, details: details ?? null });
}
