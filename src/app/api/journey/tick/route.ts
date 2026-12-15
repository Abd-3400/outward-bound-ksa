import { NextResponse } from "next/server";
import { limit } from "@/lib/ratelimit";
import { loadCtx, audit } from "@/lib/journey/server/context";
import { tick } from "@/lib/journey/server/engine";
import { pushOpsNotifications } from "@/lib/journey/server/notify";
import { isCron, staff } from "@/lib/journey/server/auth";
import { refreshWeather } from "@/lib/weather/refresh";
import { instructorMessages } from "@/lib/journey/server/instructors";

export const maxDuration = 300;
export const dynamic = "force-dynamic";

/** Runs the journey engine. Called every 10 minutes by Supabase pg_cron, or by staff ("run now"). */
async function run(req: Request) {
  const cron = isCron(req);
  if (!cron) { const rl = await limit(req, "journey-tick", 10, 60); if (rl) return rl; }
  const me = cron ? null : await staff(req);
  if (!cron && !me) return NextResponse.json({ error: "غير مصرح" }, { status: 401 });
  const ctx = await loadCtx();
  const stats = await tick(ctx);
  // phone alerts for operations notifications (tasks, approvals, decisions, delegation…)
  // weather for courses within the forecast window (each refetched every 3 hours), then the weather rules
  stats.weather_courses = await refreshWeather(ctx.db).then((r) => r.fetched).catch(() => -1);
  // alerts (owner, due, escalation), collaborator call waves, lead reminders, Sunday summary
  const cycle = await ctx.db.rpc("ops_cycle");
  stats.ops_alerts_new = Number((cycle.data as { new?: number } | null)?.new ?? -1);
  const im = await instructorMessages(ctx).catch(() => null);
  stats.instructor_messages = im && "invites" in im ? im.invites + im.thanks + im.journey : 0;
  stats.ops_push = await pushOpsNotifications(ctx).catch(() => 0);
  if (me) await audit(ctx.db, "journey", null, "tick", me.id, { now: ctx.now.toISOString(), stats });
  return NextResponse.json({ ok: true, now: ctx.now.toISOString(), simulation: ctx.settings.simulation_mode, stats });
}
export const POST = run;
export const GET = run;
