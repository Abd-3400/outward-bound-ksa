import { TYPE_LABEL } from "@/lib/plan";
import { aiContent, contentRequest, SEASON_LABEL } from "@/lib/schema";
import { failFrom, fail, generateJson } from "@/lib/server/ai";
import { guard } from "@/lib/server/guard";
import { unsupportedNumbers } from "@/lib/text";

export const maxDuration = 180;

const INSTRUCTIONS = `أنت كاتب محتوى عربي لوجهات السياحة الزراعية. اكتب بعربية فصيحة سهلة ودافئة، بلا مبالغة.

المشروع تصوّر أولي لم يُنفَّذ بعد، فاكتب بصيغة ما نخطط له، ولا توحِ بأن المرافق قائمة أو أن الحجز متاح الآن.
استخدم الحقائق المعطاة فقط. لا تخترع إحصائيات أو أرقاماً أو جوائز أو شهادات أو تقييمات أو شركاء أو جهات داعمة أو أرقام تواصل أو مواعيد أو مواسم أو فعاليات أو أصنافاً. إن نقصت معلومة فتجاوزها.
في كل النصوص، ومنها المنشور: لا تجزم بموعد إزهار أو حصاد، ولا تقل إن المحصول يُشاهد في موسم معين. إن ربطت بينهما فاكتب «إذا كان المحصول في موسمه». موسم الزيارة هدف للمالك وليس موعد افتتاح، فلا تعد الزوار باستقبالهم فيه ولا بموعد قريب.
لا تنسب إلى المكان صفة لم تُذكر، مثل الأمان أو الهدوء أو الإطلالة أو برودة الجو أو البعد عن الزحام أو القرب من معلم.
قد تكون الملاحظات موجهة للمخطط لا للزوار، فلا تنشر منها ما هو داخلي أو شخصي، ولا تذكر الميزانية.

المطلوب، بهذا الترتيب:
- audience: شريحتان أو ثلاث من الزوار المحتملين، والأولى هي الأنسب. استنتجها من المحصول والموسم ووصف المكان والمرافق المعطاة.
  name: اسم قصير للشريحة. who: من هم، في جملة. need: ما الذي يبحثون عنه في زيارة كهذه، في جملة. appeal: ما قد يجذبهم في هذه المزرعة تحديداً، في جملة. basis: أي المعطيات قادك إلى هذه الشريحة، في جملة. سمِّ المحصول دائماً، ثم الموسم ووصف المكان إن ذُكرا.
  اجعل الشرائح مختلفة فعلاً في احتياجها، وابنها على ما يميز هذا المحصول، لا على المقهى والجلسات وحدها.
  هذا اقتراح للتفكير وليس بيانات سوق، فاكتب بصيغة الاحتمال. لا تذكر أعماراً بالأرقام ولا نسباً ولا أحجام سوق ولا دخلاً، ولا تنسب شيئاً إلى دراسات، ولا تعمّم على جنسية أو منطقة أو فئة.
  إن لم يُحدد الموسم فلا تفترض موسماً.
- اكتب بقية النصوص لتخاطب الشريحة الأولى دون أن تسمّيها أو تذكر أنها مستهدفة.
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
  const { farm, season, place, observations, facilities, ticket } = body.data;

  const facts = `الحقائق:
- اسم المزرعة: ${farm.name || "غير محدد، فاكتب «مزرعتنا»"}
- الموقع: الطائف
- المحاصيل: ${farm.crops.join("، ")}
- موسم الزيارة الذي يستهدفه المالك: ${season === "any" ? "لم يُحدد" : SEASON_LABEL[season]}
- وصف المكان كما كتبه المالك: ${place || "لم يكتب وصفاً"}
- ما ظهر في صورة المزرعة: ${observations.join(" ") || "لا يوجد"}
- المرافق المقترحة: ${facilities.map((f) => `${TYPE_LABEL[f.type]} (${f.label})`).join("، ")}
- رسم الدخول التجريبي: ${ticket} ر.س للزائر
- لا يُبنى أي مرفق فوق المزروع، وقد يُقترح نقل مربعات محدودة منه داخل المزرعة. لا تذكر النقل في النص
- ملاحظات المالك: ${farm.notes || "لا توجد"}`;

  try {
    const content = await generateJson({ schema: aiContent, name: "farm_marketing", instructions: INSTRUCTIONS, text: facts, effort: "low", timeoutMs: 170_000 });
    return Response.json({ content, unsupported: unsupportedNumbers(JSON.stringify(content), facts) });
  } catch (err) {
    return failFrom(err);
  }
}
