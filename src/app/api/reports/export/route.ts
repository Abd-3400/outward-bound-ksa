import { NextResponse } from "next/server";
import { limit } from "@/lib/ratelimit";
import { caller, adminClient } from "@/lib/server";
import { BUILDERS } from "@/lib/reports/build";
import { REPORTS, type Filters } from "@/lib/reports/doc";
import { renderPdf } from "@/lib/reports/pdf";
import { renderXlsx } from "@/lib/reports/xlsx";
import { audit } from "@/lib/journey/server/context";
import { todayRiyadh } from "@/lib/reports/build";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f-]{36}$/i;

/** GET /api/reports/export?type=journey&format=pdf|xlsx&from=&to=&course=&trainer=&team= */
export async function GET(req: Request) {
  const me = await caller(req);
  if (!me) return NextResponse.json({ error: "غير مصرح" }, { status: 401 });
  const rl = await limit(req, "export", 20, 60, me.profile.id); if (rl) return rl;
  const u = new URL(req.url);
  const type = u.searchParams.get("type") ?? "";
  const format = u.searchParams.get("format") === "xlsx" ? "xlsx" : "pdf";
  const def = REPORTS.find((r) => r.key === type);
  if (!def || !BUILDERS[type]) return NextResponse.json({ error: "تقرير غير معروف" }, { status: 400 });
  const role = me.profile.role;
  // Trainers may export the evaluation summary and equipment report of their own course.
  const ownCourse = role === "trainer" && ["evaluation", "equipment"].includes(type);
  if (!(def.roles as string[]).includes(role) && !ownCourse) return NextResponse.json({ error: "غير مصرح لهذا التقرير" }, { status: 403 });

  const f: Filters = {};
  const g = (k: string) => u.searchParams.get(k) || undefined;
  if (g("from") && DATE.test(g("from")!)) f.from = g("from");
  if (g("to") && DATE.test(g("to")!)) f.to = g("to");
  if (g("course") && UUID.test(g("course")!)) f.course = g("course");
  if (g("trainer") && UUID.test(g("trainer")!)) f.trainer = g("trainer");
  if (g("team") && /^\d{1,2}$/.test(g("team")!)) f.team = Number(g("team"));

  const db = adminClient();
  if (ownCourse) {
    if (!f.course) return NextResponse.json({ error: "اختر الدورة" }, { status: 400 });
    const { data: c } = await db.from("courses").select("trainer_id").eq("id", f.course).maybeSingle();
    if (c?.trainer_id !== me.profile.id) return NextResponse.json({ error: "غير مصرح" }, { status: 403 });
  }

  try {
    const doc = await BUILDERS[type](db, f);
    const file = format === "pdf" ? await renderPdf(doc) : await renderXlsx(doc);
    await audit(db, "report_export", type, `export:${format}`, me.profile.id, { filters: f, title: doc.title });
    const name = `obksa-${type}-${todayRiyadh()}.${format}`;
    return new Response(new Uint8Array(file), {
      headers: {
        "Content-Type": format === "pdf" ? "application/pdf" : "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${name}"; filename*=UTF-8''${encodeURIComponent(`${doc.title}.${format}`)}`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    return NextResponse.json({ error: `تعذّر إنشاء التقرير: ${(e as Error).message}` }, { status: 500 });
  }
}
