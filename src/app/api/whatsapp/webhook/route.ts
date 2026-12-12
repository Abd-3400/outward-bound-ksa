import { limit } from "@/lib/ratelimit";
import { NextResponse, after } from "next/server";
import { createHmac } from "node:crypto";
import { loadCtx } from "@/lib/journey/server/context";
import { handleInbound, type Inbound } from "@/lib/journey/server/inbound";
import { safeEqual } from "@/lib/journey/server/auth";
import { waPhone } from "@/lib/format";
import { addDaysISO, riyadhParts } from "@/lib/journey/shared";
import type { Course, Participant } from "@/lib/types";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** Meta webhook verification (GET with hub.challenge). */
export async function GET(req: Request) {
  const u = new URL(req.url);
  const token = process.env.WHATSAPP_VERIFY_TOKEN;
  if (token && u.searchParams.get("hub.mode") === "subscribe" && safeEqual(u.searchParams.get("hub.verify_token") ?? "", token))
    return new Response(u.searchParams.get("hub.challenge") ?? "", { status: 200 });
  return new Response("forbidden", { status: 403 });
}

interface WaMessage {
  from: string; id: string; type: string;
  text?: { body: string };
  interactive?: { type: string; button_reply?: { id: string; title: string }; list_reply?: { id: string; title: string } };
  button?: { payload: string; text: string };
}

/** Incoming messages and delivery statuses from WhatsApp Cloud API. */
export async function POST(req: Request) {
  const rl = await limit(req, "wa", 300, 60); if (rl) return rl;
  const raw = await req.text();
  const secret = process.env.WHATSAPP_APP_SECRET;
  const sig = req.headers.get("x-hub-signature-256") ?? "";
  if (!secret) return NextResponse.json({ error: "WHATSAPP_APP_SECRET is not set" }, { status: 500 });
  const expected = "sha256=" + createHmac("sha256", secret).update(raw).digest("hex");
  if (!safeEqual(sig, expected)) return NextResponse.json({ error: "bad signature" }, { status: 401 });

  const body = JSON.parse(raw) as { entry?: { changes?: { value?: { messages?: WaMessage[]; statuses?: { id: string; status: string; errors?: { title?: string }[] }[] } }[] }[] };
  const values = (body.entry ?? []).flatMap((e) => (e.changes ?? []).map((c) => c.value ?? {}));

  // Answer Meta straight away; do the work afterwards.
  after(async () => {
    const ctx = await loadCtx();
    for (const v of values) {
      for (const st of v.statuses ?? [])
        await ctx.db.from("journey_messages").update({ status: st.status, error: st.errors?.[0]?.title ?? null }).eq("provider_id", st.id).neq("status", "read");
      for (const m of v.messages ?? []) {
        const { data: dup } = await ctx.db.from("journey_messages").select("id").eq("provider_id", m.id).maybeSingle();
        if (dup) continue; // Meta retries deliveries
        const found = await findParticipant(ctx.db, m.from);
        if (!found) continue;
        let msg: Inbound;
        if (m.type === "interactive") {
          const r = m.interactive?.button_reply ?? m.interactive?.list_reply;
          msg = { type: "button", id: r?.id, text: r?.title ?? "", providerId: m.id };
        } else if (m.type === "button") msg = { type: "button", id: m.button?.payload, text: m.button?.text ?? "", providerId: m.id };
        else if (m.type === "text") msg = { type: "text", text: m.text?.body ?? "", providerId: m.id };
        else msg = { type: "text", text: `[${m.type}]`, providerId: m.id };
        await handleInbound(ctx, found.p, found.c, msg);
      }
    }
  });
  return NextResponse.json({ ok: true });
}

/** The participant with this number in the nearest upcoming/recent course. */
async function findParticipant(db: Awaited<ReturnType<typeof loadCtx>>["db"], from: string) {
  const today = riyadhParts(new Date()).date;
  const { data: cs } = await db.from("courses").select("*").neq("status", "archived").gte("start_date", addDaysISO(today, -30)).order("start_date");
  const courses = (cs ?? []) as Course[];
  if (!courses.length) return null;
  const { data: ps } = await db.from("participants").select("*").in("course_id", courses.map((c) => c.id));
  const want = waPhone(from);
  const matches = ((ps ?? []) as Participant[]).filter((p) => waPhone(p.phone) === want);
  if (!matches.length) return null;
  const order = (p: Participant) => courses.findIndex((c) => c.id === p.course_id);
  const upcoming = matches.filter((p) => (courses[order(p)]?.start_date ?? "") >= addDaysISO(today, -7));
  const p = (upcoming.length ? upcoming : matches).sort((a, b) => order(a) - order(b))[0];
  return { p, c: courses[order(p)] };
}
