import { NextResponse } from "next/server";
import { limit } from "@/lib/ratelimit";
import Anthropic from "@anthropic-ai/sdk";
import { caller, userClient } from "@/lib/server";
import { CRITERIA } from "@/lib/constants";
import type { Course, DailyEvaluation, FirstImpression, Participant, TeamDay, Activity } from "@/lib/types";

export const maxDuration = 120;

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["strengths", "improvements", "advice", "trainer_message"],
  properties: {
    strengths: { type: "string", description: "نقاط القوة: 2-4 جمل أو نقاط قصيرة مبنية على الأدلة" },
    improvements: { type: "string", description: "مجالات التطوير: 2-3 نقاط بصياغة إيجابية" },
    advice: { type: "string", description: "نصيحة عملية من المدرب للمرحلة القادمة" },
    trainer_message: { type: "string", description: "رسالة شخصية مشجعة من المدرب للمشارك (3-4 جمل)" },
  },
};

const SYSTEM = `أنت مدرب خبير في "أوتوورد باوند السعودية" — منصة وطنية للتعلّم التجريبي في الطبيعة.
قيمنا: التعلّم التجريبي في الطبيعة، القيادة، المرونة والصمود، العمل الجماعي، احترام البيئة.
تكتب مسودة تقرير نهائي شخصي باللغة العربية الفصحى المبسطة لمشارك أنهى رحلة ميدانية.
- النبرة: مشجعة، دافئة، صادقة، ومحترمة. خاطب المشارك مباشرة بصيغة المخاطَب.
- استند فقط إلى البيانات المعطاة (التقييمات، الأنشطة، الملاحظات). لا تخترع أحداثًا.
- اربط الملاحظات بأنشطة الرحلة عند الإمكان (مثل الملاحة بالبوصلة أو نصب الخيام).
- اذكر مجالات التطوير بلغة نمو إيجابية، دون أرقام التقييم ودون أي عبارات جارحة.
- لا تذكر أن التقرير مكتوب بالذكاء الاصطناعي.`;

export async function POST(req: Request) {
  const pre = await limit(req, "ai-ip", 30, 60); if (pre) return pre;
  const me = await caller(req);
  if (!me) return NextResponse.json({ error: "غير مصرح" }, { status: 401 });
  const rl = await limit(req, "ai-user", 10, 600, me.profile.id); if (rl) return rl;
  if (!process.env.AI_API_KEY) return NextResponse.json({ error: "مفتاح الذكاء الاصطناعي غير مُعدّ (AI_API_KEY)" }, { status: 500 });

  const { participant_id } = (await req.json()) as { participant_id?: string };
  if (!participant_id) return NextResponse.json({ error: "participant_id مطلوب" }, { status: 400 });

  // Read everything as the calling user — RLS guarantees they may see this participant.
  const db = userClient(me.token);
  const { data: p } = await db.from("participants").select("*").eq("id", participant_id).maybeSingle<Participant>();
  if (!p) return NextResponse.json({ error: "المشارك غير موجود" }, { status: 404 });
  const { data: course } = await db.from("courses").select("*").eq("id", p.course_id).single<Course>();
  if (!course || (me.profile.role !== "admin" && course.trainer_id !== me.profile.id))
    return NextResponse.json({ error: "غير مصرح" }, { status: 403 });

  const [{ data: fi }, { data: evals }, { data: tds }, { data: acts }, { data: trainer }] = await Promise.all([
    db.from("first_impressions").select("*").eq("participant_id", p.id).maybeSingle<FirstImpression>(),
    db.from("daily_evaluations").select("*").eq("participant_id", p.id).order("day"),
    db.from("team_days").select("*").eq("course_id", course.id).eq("team", p.team),
    db.from("activities").select("*"),
    db.from("profiles").select("full_name").eq("id", course.trainer_id ?? "").maybeSingle<{ full_name: string }>(),
  ]);

  const actName = new Map(((acts ?? []) as Activity[]).map((a) => [a.id, a.name_ar]));
  const days = ((evals ?? []) as DailyEvaluation[]).map((e) => {
    const td = ((tds ?? []) as TeamDay[]).find((t) => t.day === e.day);
    return [
      `اليوم ${e.day}:`,
      `  الأنشطة: ${td?.activity_ids.map((a) => actName.get(a)).filter(Boolean).join("، ") || "غير مسجلة"}`,
      `  التقييمات (من 5): ${CRITERIA.map((c) => `${c.label} ${e[c.key]}`).join("، ")}`,
      e.note ? `  ملاحظة المدرب: ${e.note}` : "",
    ].filter(Boolean).join("\n");
  });

  const prompt = `بيانات المشارك:
الاسم: ${p.full_name}
الدورة: ${course.name} (${course.days} أيام)، الفريق ${p.team}
المدرب: ${trainer?.full_name ?? "—"}

الانطباع الأول (مشرف الباص): ${fi ? `${fi.rating}/5${fi.note ? ` — ${fi.note}` : ""}` : "غير مسجل"}

رحلة المشارك يومًا بيوم:
${days.join("\n\n") || "لا توجد تقييمات يومية بعد."}

اكتب مسودة التقرير النهائي (نقاط القوة، مجالات التطوير، نصيحة المدرب، رسالة المدرب). لاحظ التطور بين الأيام إن وُجد.`;

  const client = new Anthropic({ apiKey: process.env.AI_API_KEY });
  let draft: { strengths: string; improvements: string; advice: string; trainer_message: string };
  try {
    const res = await client.beta.messages.create({
      model: process.env.AI_MODEL || "claude-opus-5-5",
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "medium", format: { type: "json_schema", schema: SCHEMA } },
      system: SYSTEM,
      messages: [{ role: "user", content: prompt }],
    });
    if (res.stop_reason === "refusal") return NextResponse.json({ error: "تعذّر إنشاء المسودة لهذا المشارك، اكتبها يدويًا." }, { status: 422 });
    const text = res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
    draft = JSON.parse(text);
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) return NextResponse.json({ error: "مفتاح الذكاء الاصطناعي غير صالح" }, { status: 500 });
    if (e instanceof Anthropic.RateLimitError) return NextResponse.json({ error: "ضغط كبير على خدمة الذكاء الاصطناعي، حاول بعد قليل" }, { status: 429 });
    if (e instanceof Anthropic.APIError) return NextResponse.json({ error: `خطأ من خدمة الذكاء الاصطناعي: ${e.message}` }, { status: 502 });
    return NextResponse.json({ error: "تعذّر قراءة المسودة، حاول مرة أخرى" }, { status: 502 });
  }

  const row = {
    participant_id: p.id,
    course_id: course.id,
    ...draft,
    status: "draft",
    ai_generated_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  };
  const { error } = await db.from("reports").upsert(row, { onConflict: "participant_id" });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json(row);
}
