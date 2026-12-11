import "server-only";
import type { Course, Participant } from "@/lib/types";
import { waPhone } from "@/lib/format";
import { isQuiet } from "../shared";
import { render, values, type Ctx } from "./context";
import { whatsapp, WA_TEMPLATE_PARAMS, type Btn } from "./providers";

export type SendResult =
  | { status: "sent" | "simulated"; id: string }
  | { status: "failed"; id: string; error: string }
  | { status: "duplicate" | "no_consent" | "opted_out" | "no_phone" | "quiet_hours" };

interface SendArgs {
  participant: Participant;
  course: Course;
  kind: string;
  /** Template key; defaults to `kind`. Ignored when `body` is given. */
  template?: string;
  body?: string;
  buttons?: Btn[];
  list?: { button: string; rows: Btn[] };
  dedupeKey?: string;
  /** Business-initiated automated message: respects quiet hours and opt-out. */
  automated: boolean;
  /** Send to the parent / emergency contact instead of the participant. */
  toGuardian?: boolean;
  sentBy?: string | null;
  ai?: Record<string, unknown>;
}

/** Send one WhatsApp message (or simulate it) and record it in the communication log. */
export async function sendWhatsApp(ctx: Ctx, a: SendArgs): Promise<SendResult> {
  const p = a.participant;
  if (a.toGuardian ? !p.consent_family : !p.consent_whatsapp) return { status: "no_consent" };
  if (a.automated && p.opted_out) return { status: "opted_out" };
  const to = waPhone(a.toGuardian ? p.guardian_phone : p.phone);
  if (!to) return { status: "no_phone" };
  if (a.automated && isQuiet(ctx.now, ctx.settings.quiet_start, ctx.settings.quiet_end)) return { status: "quiet_hours" };

  const body = a.body ?? render(ctx, a.template ?? a.kind, p, a.course);
  const provider = whatsapp(ctx.settings.simulation_mode);
  const buttons = a.buttons ?? a.list?.rows ?? null;

  // Reserve the log row first: the unique dedupe key stops a message going out twice
  // even if two engine runs overlap.
  const { data: row, error } = await ctx.db
    .from("journey_messages")
    .insert({
      course_id: a.course.id, participant_id: p.id, direction: "out", channel: "whatsapp", kind: a.kind, recipient: to,
      body, buttons, status: "queued", dedupe_key: a.dedupeKey ?? null, sent_by: a.sentBy ?? null, ai: a.ai ?? null,
      payload: a.toGuardian ? { to: "guardian" } : null, created_at: ctx.now.toISOString(),
    })
    .select("id")
    .single();
  if (error) {
    if (error.code === "23505") return { status: "duplicate" };
    throw new Error(error.message);
  }

  // Business-initiated messages use an approved template when one is configured (required by
  // WhatsApp outside the 24-hour customer-service window).
  const tplName = ctx.settings.wa_templates?.[a.template ?? a.kind];
  const tplDef = WA_TEMPLATE_PARAMS[a.template ?? a.kind];
  let template;
  if (!provider.simulated && a.automated && tplName && tplDef) {
    const v = values(ctx, p, a.course);
    template = { name: tplName, lang: "ar", params: tplDef.params.map((k) => v[k] ?? ""), buttonPayloads: tplDef.buttons };
  }
  try {
    const res = await provider.send({ to, body, buttons: a.buttons, list: a.list, template });
    const status = provider.simulated ? "simulated" : "sent";
    await ctx.db.from("journey_messages").update({ status, provider_id: res.id }).eq("id", row.id);
    return { status, id: row.id };
  } catch (e) {
    const msg = (e as Error).message;
    await ctx.db.from("journey_messages").update({ status: "failed", error: msg }).eq("id", row.id);
    return { status: "failed", id: row.id, error: msg };
  }
}

/** Internal log line (notes, system events, call summaries). */
export async function logEvent(
  ctx: Ctx,
  e: { courseId: string; participantId: string | null; channel: "note" | "system" | "call" | "email"; kind: string; body: string; direction?: "out" | "in" | "internal"; status?: string; sentBy?: string | null; dedupeKey?: string; payload?: Record<string, unknown> },
) {
  const { data, error } = await ctx.db
    .from("journey_messages")
    .insert({
      course_id: e.courseId, participant_id: e.participantId, channel: e.channel, kind: e.kind, body: e.body,
      direction: e.direction ?? "internal", status: e.status ?? "logged", sent_by: e.sentBy ?? null, dedupe_key: e.dedupeKey ?? null,
      payload: e.payload ?? null, created_at: ctx.now.toISOString(),
    })
    .select("id")
    .single();
  if (error && error.code !== "23505") throw new Error(error.message);
  return data?.id as string | undefined;
}
