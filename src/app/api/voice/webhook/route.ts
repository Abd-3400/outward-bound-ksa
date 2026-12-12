import { NextResponse } from "next/server";
import { limit } from "@/lib/ratelimit";
import { loadCtx } from "@/lib/journey/server/context";
import { finishCall } from "@/lib/journey/server/calls";
import { safeEqual } from "@/lib/journey/server/auth";
import type { JourneyCall } from "@/lib/types";

export const dynamic = "force-dynamic";
const OUTCOMES = ["confirmed", "declined", "question", "wants_human", "no_answer", "failed"];

/**
 * Result of an automated call, posted by the voice-agent service:
 *   Authorization: Bearer $VOICE_WEBHOOK_SECRET
 *   { "call_id": "...", "outcome": "confirmed|declined|question|wants_human|no_answer|failed", "summary": "...", "transcript": "..." }
 */
export async function POST(req: Request) {
  const rl = await limit(req, "voice", 120, 60); if (rl) return rl;
  const secret = process.env.VOICE_WEBHOOK_SECRET;
  const got = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!secret || !got || !safeEqual(got, secret)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const b = (await req.json().catch(() => ({}))) as { call_id?: string; provider_call_id?: string; outcome?: string; summary?: string; transcript?: string };
  if (!b.outcome || !OUTCOMES.includes(b.outcome)) return NextResponse.json({ error: "invalid outcome" }, { status: 400 });
  const ctx = await loadCtx();
  const col = b.call_id && /^[0-9a-f-]{36}$/i.test(b.call_id) ? "id" : "provider_call_id";
  const { data: call } = await ctx.db.from("journey_calls").select("*").eq(col, b.call_id ?? b.provider_call_id ?? "").maybeSingle<JourneyCall>();
  if (!call) return NextResponse.json({ error: "call not found" }, { status: 404 });
  if (call.status !== "in_progress" && call.status !== "scheduled") return NextResponse.json({ ok: true, ignored: "already finished" });
  await finishCall(ctx, call, { outcome: b.outcome, summary: b.summary?.slice(0, 1000), transcript: b.transcript?.slice(0, 20000) });
  return NextResponse.json({ ok: true });
}
