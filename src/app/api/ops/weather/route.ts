import { NextResponse } from "next/server";
import { limit } from "@/lib/ratelimit";
import { caller, userClient, adminClient } from "@/lib/server";
import { refreshWeather } from "@/lib/weather/refresh";

export const runtime = "nodejs";
export const maxDuration = 30;
export const dynamic = "force-dynamic";

/** POST /api/ops/weather {course_id} — "update now" on the course page. The caller must be able to see the course. */
export async function POST(req: Request) {
  const me = await caller(req);
  if (!me) return NextResponse.json({ error: "غير مصرح" }, { status: 401 });
  const rl = await limit(req, "ops-weather", 6, 60, me.profile.id); if (rl) return rl;
  const body = (await req.json().catch(() => ({}))) as { course_id?: string };
  if (!body.course_id || !/^[0-9a-f-]{36}$/i.test(body.course_id)) return NextResponse.json({ error: "كورس غير صحيح" }, { status: 400 });
  const { data: c } = await userClient(me.token).from("courses").select("id,location_id").eq("id", body.course_id).maybeSingle();
  if (!c) return NextResponse.json({ error: "الكورس غير متاح" }, { status: 404 });
  if (!c.location_id) return NextResponse.json({ error: "اختر موقع الكورس أولًا" }, { status: 400 });
  try {
    const r = await refreshWeather(adminClient(), { courseId: body.course_id, force: true });
    if (r.failed && !r.fetched) return NextResponse.json({ error: `تعذّر جلب الطقس من MET Norway: ${r.failed}` }, { status: 502 });
    if (!r.fetched) return NextResponse.json({ error: "لا توجد توقعات: الموقع بلا إحداثيات، أو الكورس انتهى أو يبدأ بعد أكثر من 9 أيام" }, { status: 422 });
    return NextResponse.json({ ok: true, ...r });
  } catch (e) {
    return NextResponse.json({ error: `تعذّر جلب الطقس: ${(e as Error).message}` }, { status: 502 });
  }
}
