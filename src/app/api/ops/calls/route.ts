import { NextResponse } from "next/server";
import { limit } from "@/lib/ratelimit";
import { caller, userClient } from "@/lib/server";
import { loadCtx } from "@/lib/journey/server/context";
import { instructorMessages } from "@/lib/journey/server/instructors";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

/** POST /api/ops/calls {call_id} — send the invitations of a call now instead of at the next 10-minute tick. */
export async function POST(req: Request) {
  const me = await caller(req);
  if (!me) return NextResponse.json({ error: "غير مصرح" }, { status: 401 });
  const rl = await limit(req, "ops-calls", 10, 60, me.profile.id); if (rl) return rl;
  const body = (await req.json().catch(() => ({}))) as { call_id?: string };
  if (!body.call_id || !/^[0-9a-f-]{36}$/i.test(body.call_id)) return NextResponse.json({ error: "نداء غير صحيح" }, { status: 400 });
  const { data: ok } = await userClient(me.token).rpc("has_perm", { p: "instructors.manage" });
  if (!ok) return NextResponse.json({ error: "إرسال النداء لقسم التكليف" }, { status: 403 });
  const stats = await instructorMessages(await loadCtx());
  return NextResponse.json({ ok: true, ...stats });
}
