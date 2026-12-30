import "server-only";
import OpenAI from "openai";
import { zodTextFormat } from "openai/helpers/zod";
import type { ResponseInput } from "openai/resources/responses/responses";
import type { z } from "zod";

export const TEXT_MODEL = process.env.OPENAI_TEXT_MODEL || "gpt-6.3-astra";
export const IMAGE_MODEL = process.env.OPENAI_IMAGE_MODEL || "gpt-image-2.6-sunburst";
const QUALITIES = ["low", "medium", "high", "xhigh", "max", "auto"] as const;
export const IMAGE_QUALITY = QUALITIES.find((q) => q === process.env.OPENAI_IMAGE_QUALITY) ?? "medium";

const ERRORS = {
  missing_key: [503, "مفتاح OpenAI غير مضبوط على الخادم. أضف OPENAI_API_KEY إلى متغيرات البيئة ثم أعد النشر."],
  bad_key: [502, "رفض OpenAI مفتاح الخادم. تحقق من صحة OPENAI_API_KEY."],
  no_access: [502, "حساب OpenAI لا يملك صلاحية هذا النموذج. قد يلزم توثيق المؤسسة في إعدادات OpenAI."],
  no_model: [502, "النموذج المحدد غير موجود أو غير متاح لهذا الحساب. راجع اسم النموذج في متغيرات البيئة."],
  quota: [502, "لا يوجد رصيد في حساب OpenAI. أضف رصيداً من صفحة الفوترة ثم أعد المحاولة."],
  spend_limit: [502, "بلغ حساب OpenAI حد الإنفاق أو الاستخدام المسموح. ارفع الحد من إعدادات OpenAI ثم أعد المحاولة."],
  busy: [503, "خدمة OpenAI مزدحمة الآن. انتظر دقيقة ثم أعد المحاولة."],
  timeout: [504, "استغرق الذكاء الاصطناعي وقتاً أطول من المسموح. أعد المحاولة."],
  bad_photo: [422, "الصورة لا تصلح للتحليل."],
  refused: [422, "رفض الذكاء الاصطناعي هذا الطلب. عدّل النص أو الصورة ثم أعد المحاولة."],
  bad_output: [502, "أعاد الذكاء الاصطناعي نتيجة ناقصة أو غير صالحة، فلم نعرضها. أعد المحاولة."],
  upstream: [502, "تعذّر الحصول على نتيجة من OpenAI. أعد المحاولة بعد قليل."],
  bad_input: [400, "البيانات المرسلة غير مكتملة أو غير صالحة. راجع الخطوات السابقة."],
  app_limit: [429, "بلغت حد الطلبات لهذه الساعة. أعد المحاولة لاحقاً."],
  forbidden: [403, "الطلب مرفوض."],
} as const;
export type ErrorCode = keyof typeof ERRORS;

export class AiFailure extends Error {
  constructor(public code: ErrorCode, public detail?: string) {
    super(code);
  }
}

export function fail(code: ErrorCode, detail?: string): Response {
  const [status, message] = ERRORS[code];
  return Response.json({ error: { code, message: detail ? `${message} ${detail}` : message } }, { status });
}

/** Turn any failure into a clear response. Details go to the server log only. */
export function failFrom(err: unknown): Response {
  if (err instanceof AiFailure) return fail(err.code, err.detail);
  if (err instanceof OpenAI.APIConnectionTimeoutError) return fail("timeout");
  if (err instanceof OpenAI.APIError) {
    console.error("OpenAI error", { status: err.status, code: err.code, type: err.type, requestID: err.requestID });
    // Billing failures also arrive as 429, but waiting does not fix them.
    if (/_(spend|usage)_limit_exceeded$|^billing_hard_limit_reached$/.test(err.code ?? "")) return fail("spend_limit");
    if (err.code === "credit_balance_exhausted" || err.code === "insufficient_quota" || err.type === "insufficient_quota") return fail("quota");
    if (err.code === "moderation_blocked" || err.code === "content_policy_violation") return fail("refused");
    if (err.status === 401) return fail("bad_key");
    if (err.status === 403) return fail("no_access");
    if (err.status === 404 || err.code === "model_not_found") return fail("no_model");
    if (err.status === 429 || err.status === 503) return fail("busy");
    return fail("upstream");
  }
  console.error("Unexpected error", err);
  return fail("upstream");
}

export function openai() {
  if (!process.env.OPENAI_API_KEY) throw new AiFailure("missing_key");
  return new OpenAI();
}

export async function generateJson<T extends z.ZodType>(opts: {
  schema: T;
  name: string;
  instructions: string;
  input: string | ResponseInput;
  effort: "low" | "medium";
  timeoutMs: number;
}): Promise<z.infer<T>> {
  const res = await openai().responses.create(
    {
      model: TEXT_MODEL,
      instructions: opts.instructions,
      input: opts.input,
      reasoning: { effort: opts.effort },
      text: { format: zodTextFormat(opts.schema, opts.name) },
      store: false,
    },
    { timeout: opts.timeoutMs, maxRetries: 0 },
  );
  if (res.output.some((o) => o.type === "message" && o.content.some((c) => c.type === "refusal"))) throw new AiFailure("refused");
  if (res.status !== "completed") throw new AiFailure("bad_output");
  let json: unknown;
  try {
    json = JSON.parse(res.output_text);
  } catch {
    throw new AiFailure("bad_output");
  }
  const parsed = opts.schema.safeParse(json);
  if (!parsed.success) throw new AiFailure("bad_output");
  return parsed.data;
}
