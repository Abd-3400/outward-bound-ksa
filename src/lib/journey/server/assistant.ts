import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import type { Course, CourseFaq, Participant } from "@/lib/types";
import { FAQ_CATEGORIES, FAQ_LABEL, fmtTime, riyadhAt, fmtRiyadh, courseEndDate } from "../shared";
import type { Ctx } from "./context";

export interface AssistantAnswer {
  reply: string;
  confident: boolean;
  sensitive: boolean;
  intent: "confirm" | "decline" | "question" | "human" | "other";
  category: string;
  summary: string;
}

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["reply", "confident", "sensitive", "intent", "category", "summary"],
  properties: {
    reply: { type: "string", description: "الرد على المشارك بالعربية، قصير وودود (1-4 جمل)" },
    confident: { type: "boolean", description: "true فقط إذا كانت الإجابة موجودة بوضوح في معلومات الدورة أو الأسئلة الشائعة" },
    sensitive: { type: "boolean", description: "true إذا كان الموضوع صحيًا/طبيًا، أو إلغاء/استرداد، أو شكوى، أو أمرًا شخصيًا حساسًا" },
    intent: { type: "string", enum: ["confirm", "decline", "question", "human", "other"], description: "confirm إذا أكد الحضور نصًا، decline إذا اعتذر، human إذا طلب التحدث لموظف" },
    category: { type: "string", enum: FAQ_CATEGORIES.map((c) => c.id) },
    summary: { type: "string", description: "ملخص السؤال في 3-8 كلمات للتقارير" },
  },
};

// Topics that always go to a person, whatever the model thinks.
const SENSITIVE = /(ربو|دواء|أدوية|ادوية|مرض|حساسي|سكري|السكر|صرع|علاج|إصاب|اصاب|حامل|عملية|ضغط الدم|قلب|نفسي|إلغاء|الغاء|استرداد|استرجاع|فلوس|شكوى|شكوي|زعلان|سيئ|سيء|تحرش|تنمر)/;

function courseFacts(c: Course, ctx: Ctx) {
  return [
    `اسم الرحلة: ${c.name}`,
    `تاريخ البداية: ${fmtRiyadh(riyadhAt(c.start_date, "12:00"), false)} — المدة ${c.days} أيام (حتى ${fmtRiyadh(riyadhAt(courseEndDate(c), "12:00"), false)})`,
    `موعد الباص: ${fmtTime(c.bus_time)}`,
    `نقطة التجمع: ${c.meeting_point || "سيُعلن لاحقًا"}${c.meeting_map_url ? ` (${c.meeting_map_url})` : ""}`,
    `قائمة التجهيز: ${c.packing_list || "غير محددة"}`,
    `تعليمات المعسكر: ${c.camp_rules || "غير محددة"}`,
    `رقم الطوارئ: ${c.emergency_contact || "—"}`,
    `رقم واتساب الرسمي للاستفسارات: ${ctx.settings.whatsapp_number || "—"}`,
  ].join("\n");
}

export async function answer(
  ctx: Ctx,
  p: Participant,
  c: Course,
  text: string,
  history: { direction: string; body: string | null }[],
): Promise<AssistantAnswer> {
  const regexSensitive = SENSITIVE.test(text);
  const fallback: AssistantAnswer = { reply: "", confident: false, sensitive: regexSensitive, intent: "question", category: regexSensitive ? "medical" : "other", summary: text.slice(0, 60) };
  if (!process.env.AI_API_KEY) return fallback;

  const { data: faqs } = await ctx.db.from("course_faqs").select("*").or(`course_id.eq.${c.id},course_id.is.null`).order("sort_order");
  const faqText = ((faqs ?? []) as CourseFaq[]).map((f) => `• [${FAQ_LABEL[f.category] ?? f.category}] س: ${f.question}\n  ج: ${f.answer}`).join("\n") || "لا توجد أسئلة شائعة مسجلة.";
  const convo = history.slice(-8).map((m) => `${m.direction === "in" ? "المشارك" : "نحن"}: ${m.body ?? ""}`).join("\n");

  const system = `أنت مساعد واتساب لـ"أوتوورد باوند السعودية" (منصة وطنية للتعلّم التجريبي في الطبيعة).
ترد على أسئلة المشاركين في رحلة قادمة بلغة عربية بسيطة وودودة ومناسبة للمجتمع السعودي.
القواعد:
- أجب فقط من "معلومات الرحلة" و"الأسئلة الشائعة" أدناه. لا تخترع مواعيد أو أماكن أو أسعارًا أو سياسات.
- إذا لم تجد الإجابة بوضوح: confident=false، واكتب ردًا مهذبًا بأن أحد أعضاء الفريق سيتواصل معه.
- الأسئلة الصحية/الطبية، أو الإلغاء والاسترداد، أو الشكاوى، أو أي أمر حساس: sensitive=true، ولا تقدم نصيحة طبية.
- لا تطلب بيانات شخصية حساسة. لا تذكر أنك نموذج ذكاء اصطناعي إلا إذا سُئلت مباشرة.
- الرد قصير (لا يزيد عن 4 جمل) ومناسب للقراءة على الجوال.

معلومات الرحلة:
${courseFacts(c, ctx)}

الأسئلة الشائعة:
${faqText}`;

  try {
    const client = new Anthropic({ apiKey: process.env.AI_API_KEY });
    const res = await client.beta.messages.create({
      model: process.env.AI_MODEL || "claude-opus-5-5",
      max_tokens: 2000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA } },
      system,
      messages: [{ role: "user", content: `المحادثة السابقة:\n${convo || "—"}\n\nرسالة المشارك (${p.full_name.split(" ")[0]}) الآن:\n${text}` }],
    });
    if (res.stop_reason === "refusal") return { ...fallback, sensitive: true };
    const out = JSON.parse(res.content.map((b) => (b.type === "text" ? b.text : "")).join("")) as AssistantAnswer;
    return { ...out, sensitive: out.sensitive || regexSensitive };
  } catch {
    return fallback;
  }
}
