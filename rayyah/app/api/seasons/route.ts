import { TYPE_LABEL } from "@/lib/plan";
import { aiSeasonPlans, SEASON_LABEL, seasonsRequest } from "@/lib/schema";
import { cropsIn, MONTHS, type YearSeason } from "@/lib/seasons";
import { AiFailure, fail, failFrom, generateJson } from "@/lib/server/ai";
import { guard } from "@/lib/server/guard";
import { unsupportedNumbers } from "@/lib/text";

export const maxDuration = 120;

const ORDER: YearSeason[] = ["spring", "summer", "autumn", "winter"];

const INSTRUCTIONS = `أنت مستشار تسويق للسياحة الزراعية، تكتب لصاحب مزرعة في الطائف بعربية فصيحة سهلة ومباشرة.

المطلوب: plans فيها أربع خطط بالضبط، واحدة لكل موسم: spring وsummer وautumn وwinter.
لكل خطة:
- customer: العميل المستهدف في هذا الموسم: من هو وما الذي يبحث عنه، في جملة أو جملتين.
- attract: كيف يجذبه المالك: القناة والرسالة والتوقيت قبل الموسم، في جملة أو جملتين، بخطوات يستطيع تنفيذها وحده.
- experience: تجربة ريفية واحدة محددة يقدمها داخل المزرعة: ماذا يفعل الزائر خطوة بخطوة، في جملتين.

القواعد:
- اربط كل خطة بما يُحصد في ذلك الموسم حسب التقويم المعطى. إذا لم يُحصد فيه شيء معروف، فاقترح تجربة لا تعد بثمر ولا بورد، مثل المشاركة في أعمال المزرعة أو ورشة بمنتجات مجففة أو جلسة ريفية، ولا تذكر أن محصولاً يُقطف أو يُشاهد.
- اجعل الخطط الأربع مختلفة فعلاً في العميل والتجربة.
- التجارب ريفية وزراعية فقط. لا تقترح البناء فوق المزروع، ولا نشاطاً يضر به.
- هذا اقتراح وليس بيانات سوق. لا تكتب أي رقم أو نسبة أو سعر أو عمر أو تاريخ محدد، ولا تذكر شركاء أو جهات أو فعاليات أو مهرجانات أو دراسات.
- المواعيد تقريبية، فاكتب «قرب موسم» بدل الجزم. لا تنسب إلى المكان صفة لم تُذكر.`;

export async function POST(req: Request) {
  const blocked = guard(req, "seasons", 20);
  if (blocked) return blocked;

  const body = seasonsRequest.safeParse(await req.json().catch(() => null));
  if (!body.success) return fail("bad_input");
  const { crops, calendar, place, facilities } = body.data;

  const facts = `الحقائق:
- المحاصيل: ${crops.join("، ")}
- التقويم التقريبي للحصاد:
${crops.map((c) => `  ${c}: ${calendar[c]?.length ? calendar[c].map((m) => MONTHS[m - 1]).join("، ") : "موعده غير معروف"}`).join("\n")}
- ما يُحصد في كل موسم:
${ORDER.map((s) => `  ${s} (${SEASON_LABEL[s]}): ${cropsIn(s, crops, calendar).join("، ") || "لا شيء معروف"}`).join("\n")}
- وصف المكان كما كتبه المالك: ${place || "لم يكتب وصفاً"}
- المرافق المقترحة، ولم تُنفَّذ بعد: ${[...new Set(facilities.map((f) => TYPE_LABEL[f.type]))].join("، ")}`;

  try {
    const { plans } = await generateJson({ schema: aiSeasonPlans, name: "season_plans", instructions: INSTRUCTIONS, text: facts, effort: "low", timeoutMs: 110_000 });
    const sorted = ORDER.map((s) => plans.find((p) => p.season === s));
    if (sorted.some((p) => !p)) throw new AiFailure("bad_output");
    return Response.json({ plans: sorted, unsupported: unsupportedNumbers(JSON.stringify(plans), facts) });
  } catch (err) {
    return failFrom(err);
  }
}
