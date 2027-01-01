import "server-only";
import OpenAI from "openai";
import { zodTextFormat } from "openai/helpers/zod";
import type { z } from "zod";
import { askGemini } from "./gemini";
import { PROVIDER, type Provider } from "./provider";

export const TEXT_MODEL = process.env.OPENAI_TEXT_MODEL || "gpt-6.3-astra";

export const IMAGE_MODEL = process.env.OPENAI_IMAGE_MODEL || "gpt-image-2.6-sunburst";
const QUALITIES = ["low", "medium", "high", "xhigh", "max", "auto"] as const;
export const IMAGE_QUALITY = QUALITIES.find((q) => q === process.env.OPENAI_IMAGE_QUALITY) ?? "medium";

const NAME = { openai: "OpenAI", gemini: "Gemini" };
const KEY = { openai: "OPENAI_API_KEY", gemini: "GEMINI_API_KEY" };

/** Status and message of each failure, worded for the service that failed. */
const errorsFor = (ai: Provider) => ({
  missing_key: [503, `مفتاح ${NAME[ai]} غير مضبوط على الخادم. أضف ${KEY[ai]} إلى متغيرات البيئة ثم أعد النشر.`],
  bad_key: [502, `رفض ${NAME[ai]} مفتاح الخادم. تحقق من صحة ${KEY[ai]}.`],
  no_access: [502, ai === "openai" ? "حساب OpenAI لا يملك صلاحية هذا النموذج. قد يلزم توثيق المؤسسة في إعدادات OpenAI." : "حساب Google لا يملك صلاحية استخدام Gemini. راجع حالة المشروع في Google AI Studio."],
  no_model: [502, "النموذج المحدد غير موجود أو غير متاح لهذا الحساب. راجع اسم النموذج في متغيرات البيئة."],
  verify: [502, "تطلب Google توثيق المشروع بالجوال قبل استخدام الخطة المجانية. افتح صفحة المشاريع في Google AI Studio وأكمل التوثيق."],
  free_limit: [503, "بلغنا حد خطة Gemini المجانية. انتظر دقيقة ثم أعد المحاولة، وإن تكرر ذلك فجرّب غداً."],
  visitor_limit: [429, "استخدمت صورتيك المتاحتين. المخطط الملون أعلاه يعمل بلا حد."],
  day_limit: [429, "بلغ الموقع حده اليومي من الصور. عد غداً، والمخطط الملون أعلاه يعمل بلا حد."],
  no_counter: [503, "تعذّر التحقق من عدد الصور المتبقية، فلم نولّد الصورة. أعد المحاولة بعد قليل."],
  quota: [502, `لا يوجد رصيد في حساب ${NAME[ai]}. أضف رصيداً من صفحة الفوترة ثم أعد المحاولة.`],
  spend_limit: [502, "بلغ حساب OpenAI حد الإنفاق أو الاستخدام المسموح. ارفع الحد من إعدادات OpenAI ثم أعد المحاولة."],
  busy: [503, `خدمة ${NAME[ai]} مزدحمة الآن. انتظر دقيقة ثم أعد المحاولة.`],
  timeout: [504, "استغرق الذكاء الاصطناعي وقتاً أطول من المسموح. أعد المحاولة."],
  bad_photo: [422, "الصورة لا تصلح للتحليل."],
  refused: [422, "رفض الذكاء الاصطناعي هذا الطلب. عدّل النص أو الصورة ثم أعد المحاولة."],
  bad_output: [502, "أعاد الذكاء الاصطناعي نتيجة ناقصة أو غير صالحة، فلم نعرضها. أعد المحاولة."],
  upstream: [502, `تعذّر الحصول على نتيجة من ${NAME[ai]}. أعد المحاولة بعد قليل.`],
  bad_input: [400, "البيانات المرسلة غير مكتملة أو غير صالحة. راجع الخطوات السابقة."],
  app_limit: [429, "بلغت حد الطلبات لهذه الساعة. أعد المحاولة لاحقاً."],
  forbidden: [403, "الطلب مرفوض."],
}) as const;
export type ErrorCode = keyof ReturnType<typeof errorsFor>;

export class AiFailure extends Error {
  constructor(public code: ErrorCode, public detail?: string) {
    super(code);
  }
}

export function fail(code: ErrorCode, detail?: string, ai: Provider = PROVIDER): Response {
  const [status, message] = errorsFor(ai)[code];
  return Response.json({ error: { code, message: detail ? `${message} ${detail}` : message } }, { status });
}

/** Turn any failure into a clear response. Details go to the server log only. */
export function failFrom(err: unknown, ai: Provider = PROVIDER): Response {
  if (err instanceof AiFailure) return fail(err.code, err.detail, ai);
  if (err instanceof OpenAI.APIConnectionTimeoutError || (err instanceof DOMException && err.name === "TimeoutError")) return fail("timeout", undefined, ai);
  if (err instanceof OpenAI.APIError) {
    console.error("OpenAI error", { status: err.status, code: err.code, type: err.type, requestID: err.requestID });
    // Billing failures also arrive as 429, but waiting does not fix them.
    if (/_(spend|usage)_limit_exceeded$|^billing_hard_limit_reached$/.test(err.code ?? "")) return fail("spend_limit", undefined, ai);
    if (err.code === "credit_balance_exhausted" || err.code === "insufficient_quota" || err.type === "insufficient_quota") return fail("quota", undefined, ai);
    if (err.code === "moderation_blocked" || err.code === "content_policy_violation") return fail("refused", undefined, ai);
    if (err.status === 401) return fail("bad_key", undefined, ai);
    if (err.status === 403) return fail("no_access", undefined, ai);
    if (err.status === 404 || err.code === "model_not_found") return fail("no_model", undefined, ai);
    if (err.status === 429 || err.status === 503) return fail("busy", undefined, ai);
    return fail("upstream", undefined, ai);
  }
  console.error("Unexpected error", err);
  return fail("upstream", undefined, ai);
}

export function openai() {
  if (!process.env.OPENAI_API_KEY) throw new AiFailure("missing_key");
  return new OpenAI();
}

export interface JsonRequest {
  schema: z.ZodType;
  name: string;
  instructions: string;
  text: string;
  /** JPEG pictures, in the order the instructions describe them. */
  images?: Buffer[];
  effort: "low" | "medium";
  timeoutMs: number;
}

async function askOpenAI(req: JsonRequest): Promise<string> {
  const images = (req.images ?? []).map((b) => ({ type: "input_image" as const, detail: "original" as const, image_url: `data:image/jpeg;base64,${b.toString("base64")}` }));
  const res = await openai().responses.create(
    {
      model: TEXT_MODEL,
      instructions: req.instructions,
      input: [{ role: "user", content: [{ type: "input_text", text: req.text }, ...images] }],
      reasoning: { effort: req.effort },
      text: { format: zodTextFormat(req.schema, req.name) },
      store: false,
    },
    { timeout: req.timeoutMs, maxRetries: 0 },
  );
  if (res.output.some((o) => o.type === "message" && o.content.some((c) => c.type === "refusal"))) throw new AiFailure("refused");
  if (res.status !== "completed") throw new AiFailure("bad_output");
  return res.output_text;
}

/** One structured answer, checked against the full schema whoever wrote it. */
export async function generateJson<T extends z.ZodType>(req: JsonRequest & { schema: T }): Promise<z.infer<T>> {
  const text = await (PROVIDER === "openai" ? askOpenAI(req) : askGemini(req));
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new AiFailure("bad_output");
  }
  const parsed = req.schema.safeParse(json);
  if (!parsed.success) {
    console.error("AI reply broke the schema", parsed.error.issues.slice(0, 3).map((i) => `${i.path.join(".")}: ${i.code}`));
    throw new AiFailure("bad_output");
  }
  return parsed.data;
}
