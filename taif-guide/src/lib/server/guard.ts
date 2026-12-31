import "server-only";

/** حد بسيط لكل عنوان IP داخل النسخة الواحدة من الخادم؛ يخفف إساءة الاستخدام ولا يغني عن حد إنفاق في حساب OpenAI. */
const hits = new Map<string, number[]>();
function limited(ip: string, max = 20, windowMs = 60_000) {
  const now = Date.now(), list = (hits.get(ip) ?? []).filter((t) => now - t < windowMs);
  list.push(now); hits.set(ip, list);
  if (hits.size > 5000) for (const [k, v] of hits) if (now - v[v.length - 1] > windowMs) hits.delete(k);
  return list.length > max;
}
/** يقرأ JSON بحد حجم، أو يعيد استجابة خطأ جاهزة. */
export async function readBody(req: Request, maxBytes: number): Promise<{ body: Record<string, unknown> } | { error: Response }> {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  if (limited(ip)) return { error: Response.json({ error: "طلبات كثيرة، انتظر دقيقة ثم حاول." }, { status: 429 }) };
  if (Number(req.headers.get("content-length") ?? 0) > maxBytes) return { error: Response.json({ error: "الحجم كبير جدًا." }, { status: 413 }) };
  const text = await req.text();
  if (text.length > maxBytes) return { error: Response.json({ error: "الحجم كبير جدًا." }, { status: 413 }) };
  try {
    const body = JSON.parse(text);
    if (body && typeof body === "object" && !Array.isArray(body)) return { body };
  } catch { /* نعيد الخطأ أدناه */ }
  return { error: Response.json({ error: "طلب غير صالح." }, { status: 400 }) };
}
