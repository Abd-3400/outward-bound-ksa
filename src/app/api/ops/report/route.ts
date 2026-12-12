import { NextResponse } from "next/server";
import { limit } from "@/lib/ratelimit";
import { caller, userClient, adminClient } from "@/lib/server";
import { OPS_REPORTS, buildOpsReport, renderCsv, type OpsFilters } from "@/lib/reports/ops";
import { renderPdf } from "@/lib/reports/pdf";
import { renderXlsx } from "@/lib/reports/xlsx";
import { audit } from "@/lib/journey/server/context";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f-]{36}$/i;

/** GET /api/ops/report?type=&format=json|xlsx|csv|pdf&from=&to=&project=&department= — runs with the caller's RLS. */
export async function GET(req: Request) {
  const me = await caller(req);
  if (!me) return NextResponse.json({ error: "غير مصرح" }, { status: 401 });
  const rl = await limit(req, "ops-report", 30, 60, me.profile.id); if (rl) return rl;
  const u = new URL(req.url);
  const type = u.searchParams.get("type") ?? "";
  const format = (["xlsx", "csv", "pdf"].includes(u.searchParams.get("format") ?? "") ? u.searchParams.get("format") : "json") as "json" | "xlsx" | "csv" | "pdf";
  const def = OPS_REPORTS.find((r) => r.key === type);
  if (!def) return NextResponse.json({ error: "تقرير غير معروف" }, { status: 400 });
  const db = userClient(me.token);
  const can = async (p: string) => { const { data } = await db.rpc("has_perm", { p }); return data === true; };
  if (!(await can("reports.view"))) return NextResponse.json({ error: "لا تملك صلاحية التقارير" }, { status: 403 });
  if (def.perm && !(await can(def.perm))) return NextResponse.json({ error: "لا تملك صلاحية هذا التقرير" }, { status: 403 });
  if (format !== "json" && !(await can("reports.export"))) return NextResponse.json({ error: "لا تملك صلاحية تصدير التقارير" }, { status: 403 });

  const f: OpsFilters = {};
  const g = (k: string) => u.searchParams.get(k) || undefined;
  if (g("from") && DATE.test(g("from")!)) f.from = g("from");
  if (g("to") && DATE.test(g("to")!)) f.to = g("to");
  if (g("project") && UUID.test(g("project")!)) f.project = g("project");
  if (g("department") && UUID.test(g("department")!)) f.department = g("department");
  try {
    const doc = await buildOpsReport(db, type, f);
    if (format === "json") return NextResponse.json(doc, { headers: { "Cache-Control": "no-store" } });
    const body = format === "csv" ? Buffer.from(renderCsv(doc), "utf8") : format === "pdf" ? await renderPdf(doc) : await renderXlsx(doc);
    await audit(adminClient(), "report_export", `ops-${type}`, `export:${format}`, me.profile.id, { filters: f, title: doc.title });
    const mime = { pdf: "application/pdf", csv: "text/csv; charset=utf-8", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }[format];
    return new Response(new Uint8Array(body), { headers: {
      "Content-Type": mime, "Cache-Control": "no-store",
      "Content-Disposition": `attachment; filename="obksa-${type}.${format}"; filename*=UTF-8''${encodeURIComponent(`${doc.title}.${format}`)}`,
    } });
  } catch (e) {
    return NextResponse.json({ error: `تعذّر إنشاء التقرير: ${(e as Error).message}` }, { status: 500 });
  }
}
