import { TYPE_LABEL } from "@/lib/plan";
import { aiContent, contentRequest } from "@/lib/schema";
import { failFrom, fail, generateJson } from "@/lib/server/ai";
import { guard } from "@/lib/server/guard";
import { unsupportedNumbers } from "@/lib/text";

export const maxDuration = 120;

const INSTRUCTIONS = `أنت كاتب محتوى عربي لوجهات السياحة الزراعية. اكتب بعربية فصيحة سهلة ودافئة، بلا مبالغة.

المشروع تصوّر أولي لم يُنفَّذ بعد، فاكتب بصيغة ما نخطط له، ولا توحِ بأن المرافق قائمة أو أن الحجز متاح الآن.
استخدم الحقائق المعطاة فقط. لا تخترع إحصائيات أو أرقاماً أو جوائز أو شهادات أو تقييمات أو شركاء أو جهات داعمة أو أرقام تواصل أو مواعيد أو مواسم أو فعاليات أو أصنافاً. إن نقصت معلومة فتجاوزها.
قد تكون الملاحظات موجهة للمخطط لا للزوار، فلا تنشر منها ما هو داخلي أو شخصي، ولا تذكر الميزانية.

المطلوب:
- description: وصف تسويقي من 60 إلى 100 كلمة.
- post: منشور لوسائل التواصل من 30 إلى 60 كلمة، دون وسوم.
- hashtags: من 3 إلى 5 وسوم عربية، دون علامة #.
- booking.headline: عنوان من 3 إلى 7 كلمات. booking.subtitle: جملة واحدة.
- booking.highlights: ثلاث نقاط قصيرة من المرافق والمحصول.
- booking.visitNotes: نقطتان أو ثلاث تحث الزائر على احترام المناطق المزروعة.`;

export async function POST(req: Request) {
  const blocked = guard(req, "content", 20);
  if (blocked) return blocked;

  const body = contentRequest.safeParse(await req.json().catch(() => null));
  if (!body.success) return fail("bad_input");
  const { farm, facilities, ticket } = body.data;

  const facts = `الحقائق:
- اسم المزرعة: ${farm.name || "غير محدد، فاكتب «مزرعتنا»"}
- الموقع: الطائف
- المحاصيل: ${farm.crops.join("، ")}
- المرافق المقترحة: ${facilities.map((f) => `${TYPE_LABEL[f.type]} (${f.label})`).join("، ")}
- رسم الدخول التجريبي: ${ticket} ر.س للزائر
- لا يُبنى أي مرفق فوق المزروع، وقد يُقترح نقل مربعات محدودة منه داخل المزرعة. لا تذكر النقل في النص
- ملاحظات المالك: ${farm.notes || "لا توجد"}`;

  try {
    const content = await generateJson({ schema: aiContent, name: "farm_marketing", instructions: INSTRUCTIONS, input: facts, effort: "low", timeoutMs: 110_000 });
    return Response.json({ content, unsupported: unsupportedNumbers(JSON.stringify(content), facts) });
  } catch (err) {
    return failFrom(err);
  }
}
